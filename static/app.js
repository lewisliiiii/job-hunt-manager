const STATUS_LABELS = {
  saved: "已收藏",
  applied: "已申請",
  interviewing: "面試中",
  offer: "已獲 Offer",
  rejected: "失敗／已拒絕",
  withdrawn: "已撤回",
  expired: "逾期失敗",
};

const state = {
  stages: [],
  stageId: null,
  jobs: [],
  settings: null,
  currentJob: null,
  page: "dashboard",
  jobFilters: [],
  editingJobId: null,
  editingStageId: null,
  activeField: null,
  activeFieldDirty: false,
  settingsDirty: false,
  lastComponentDropAt: 0,
  noticeTimer: null,
  lastDashboard: null,
  showAllUpcoming: false,
};

const FILENAME_COMPONENTS = [
  ["full_name", "用家全名"],
  ["company", "公司名稱"],
  ["position", "職位名稱"],
  ["suffix", "自訂文字"],
];

const ICONS = {
  plus: `<svg class="icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.25v9.5M3.25 8h9.5"/></svg>`,
  close: `<svg class="icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`,
  arrowLeft: `<svg class="icon-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`,
  external: `<svg class="icon-xs" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h-2a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-2M9.5 3.5h3v3M12.5 3.5L7.5 8.5"/></svg>`,
  send: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2L7.25 8.75M14 2l-4.25 12-2.5-5.25L2 6.25 14 2z"/></svg>`,
  inbox: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 9.25V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v5.25M2.5 9.25h3l1.25 2h2.5l1.25-2h3M2.5 9.25V12a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V9.25"/></svg>`,
  clock: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.25l2 1.25"/></svg>`,
  checkCircle: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M5.75 8.25L7.25 9.75l3-3.25"/></svg>`,
  more: `<svg class="icon-sm" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="8" cy="3.5" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="8" cy="12.5" r="1.2"/></svg>`,
  grip: `<svg class="icon-xs" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1"/><circle cx="10" cy="4" r="1"/><circle cx="6" cy="8" r="1"/><circle cx="10" cy="8" r="1"/><circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/></svg>`,
  chevronDown: `<svg class="icon-xs" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`,
  settings: `<svg class="icon-xs" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.25"/><path d="M8 2v1.25M8 12.75V14M2 8h1.25M12.75 8H14M3.76 3.76l.88.88M11.36 11.36l.88.88M12.24 3.76l-.88.88M4.64 11.36l-.88.88"/></svg>`,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const currentStage = () => state.stages.find((stage) => stage.id === state.stageId);
const stageQuery = () => `?stage_id=${encodeURIComponent(state.stageId)}`;
const localDateIso = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("無法連接本機伺服器。請確認終端仍在執行 python app.py，然後再試。");
  }
  const contentType = response.headers.get("content-type") || "";
  const result = contentType.includes("application/json") ? await response.json() : {};
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function hideNotice() {
  clearTimeout(state.noticeTimer);
  state.noticeTimer = null;
  const notice = $("#notice");
  notice.hidden = true;
}

function showNotice(message, isError = false) {
  const notice = $("#notice");
  const text = $("#notice-text");
  const closeButton = $("#notice-close");
  text.textContent = message;
  notice.classList.toggle("error", isError);
  notice.classList.toggle("success", !isError);
  notice.setAttribute("role", isError ? "alert" : "status");
  closeButton.hidden = !isError;
  notice.hidden = false;
  clearTimeout(state.noticeTimer);
  state.noticeTimer = isError ? null : setTimeout(hideNotice, 4800);
}

function showConfirmDialog({
  eyebrow = "確認操作",
  title = "確定要繼續嗎？",
  message = "",
  confirmLabel = "確定",
  cancelLabel = "取消",
  tone = "danger",
} = {}) {
  const dialog = $("#confirm-dialog");
  const acceptBtn = $("#confirm-dialog-accept");
  const cancelBtn = $("#confirm-dialog-cancel");
  $("#confirm-dialog-eyebrow").textContent = eyebrow;
  $("#confirm-dialog-title").textContent = title;
  $("#confirm-dialog-message").textContent = message;
  acceptBtn.textContent = confirmLabel;
  cancelBtn.textContent = cancelLabel;
  acceptBtn.className = tone === "danger"
    ? "danger-button confirm-danger-button"
    : "primary-button";

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      dialog.removeEventListener("click", onClick);
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
      resolve(result);
    };
    const onClick = (event) => {
      if (event.target === dialog || event.target.closest("[data-confirm-cancel]")) {
        finish(false);
      } else if (event.target.closest("#confirm-dialog-accept")) {
        finish(true);
      }
    };
    const onCancel = (event) => {
      event.preventDefault();
      finish(false);
    };
    dialog.addEventListener("click", onClick);
    dialog.addEventListener("cancel", onCancel);
    dialog.showModal();
    cancelBtn.focus();
  });
}

async function setPage(page) {
  const changed = page !== state.page;
  if (changed && !(await confirmLeavingJob())) return false;
  state.page = page;
  $("#dashboard-page").hidden = page !== "dashboard";
  $("#jobs-page").hidden = page !== "jobs";
  $("#job-page").hidden = page !== "job";
  $("#settings-page").hidden = page !== "settings";
  $(".topbar").hidden = page === "job";
  $("#add-job").hidden = page === "settings";
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.page === (page === "job" ? "jobs" : page)));
  $("#page-title").textContent = page === "dashboard" ? "求職總覽" : page === "settings" ? "設定" : "所有職位";
  if (page === "settings" && (changed || !$("#settings-form"))) renderSettingsPage();
  return true;
}

async function confirmLeavingJob() {
  if (state.page === "settings" && state.settingsDirty) {
    const confirmed = await showConfirmDialog({
      eyebrow: "尚未保存",
      title: "放棄設定修改？",
      message: "設定有尚未保存的修改。離開後，這些變更將不會套用。",
      confirmLabel: "放棄修改",
      cancelLabel: "繼續編輯",
    });
    if (!confirmed) return false;
    state.settingsDirty = false;
    return true;
  }
  if (state.page !== "job") return true;
  if (state.activeFieldDirty) {
    const confirmed = await showConfirmDialog({
      eyebrow: "尚未保存",
      title: "放棄欄位修改？",
      message: "這個欄位有尚未保存的修改。離開後，這些變更將不會儲存。",
      confirmLabel: "放棄修改",
      cancelLabel: "繼續編輯",
    });
    if (!confirmed) return false;
  }
  state.editingJobId = null;
  state.activeField = null;
  state.activeFieldDirty = false;
  return true;
}

function closeJobDialog() {
  if ($("#job-dialog").open) $("#job-dialog").close();
  state.editingJobId = null;
  state.activeField = null;
  state.activeFieldDirty = false;
  return true;
}

function formatDate(value, options = { month: "short", day: "numeric", year: "numeric" }) {
  if (!value) return "未設定";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("zh-HK", options).format(parsed);
}

function shortDate(value) {
  if (!value) return { month: "—", day: "—" };
  const date = new Date(`${value}T00:00:00`);
  return {
    month: new Intl.DateTimeFormat("en", { month: "short" }).format(date),
    day: new Intl.DateTimeFormat("en", { day: "2-digit" }).format(date),
  };
}

function statusPill(status) {
  return `<span class="status-pill status-${escapeHtml(status)}">${escapeHtml(STATUS_LABELS[status] || status)}</span>`;
}

function statusSelect(job) {
  const label = `${job.company} · ${job.title} 申請進度`;
  return `
    <span class="status-select-wrap" data-status-select-wrap>
      <select class="status-pill status-select status-${escapeHtml(job.status)}" data-status-select="${job.id}" aria-label="${escapeHtml(label)}">
        ${Object.entries(STATUS_LABELS).map(([key, text]) => `<option value="${key}" ${job.status === key ? "selected" : ""}>${text}</option>`).join("")}
      </select>
      ${ICONS.chevronDown}
    </span>`;
}

async function updateJobStatus(select) {
  const jobId = Number(select.dataset.statusSelect);
  const job = state.jobs.find((item) => item.id === jobId);
  const previousStatus = job ? job.status : "";
  const nextStatus = select.value;
  if (!job || nextStatus === previousStatus) return;
  select.disabled = true;
  try {
    await api(`/api/jobs/${jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await refresh();
    showNotice(`已更新為「${STATUS_LABELS[nextStatus] || nextStatus}」。`);
  } catch (error) {
    select.value = previousStatus;
    select.disabled = false;
    showNotice(error.message, true);
  }
}

function primaryDisplayMode() {
  return state.settings?.primary_display === "company" ? "company" : "title";
}

function jobDisplayPair(job) {
  return primaryDisplayMode() === "company"
    ? { primary: job.company, secondary: job.title }
    : { primary: job.title, secondary: job.company };
}

function jobOptionLabel(job) {
  const { primary, secondary } = jobDisplayPair(job);
  return `${primary} · ${secondary}`;
}

function eventDate(event) {
  return event.kind === "interview" ? event.event_date : event.due_date || event.sent_on;
}

function renderStages() {
  const visibleStages = state.stages.filter((stage) => !stage.is_hidden);
  const hiddenStages = state.stages.filter((stage) => Boolean(stage.is_hidden));
  const itemHtml = (stage) => {
    const active = stage.id === state.stageId;
    return `
      <div class="stage-item ${active ? "active" : ""}" role="listitem">
        <button type="button" class="stage-item-button" data-select-stage="${stage.id}" ${active ? 'aria-current="true"' : ""}>
          <span class="stage-item-dot" aria-hidden="true"></span>
          <span class="stage-item-name">${escapeHtml(stage.name)}</span>
        </button>
        <button type="button" class="stage-item-edit" data-edit-stage="${stage.id}" aria-label="階段設定：${escapeHtml(stage.name)}" title="階段設定">${ICONS.settings}</button>
      </div>`;
  };
  $("#stage-list").innerHTML = visibleStages.map(itemHtml).join("");
  const hiddenGroup = $("#hidden-stages-group");
  hiddenGroup.hidden = hiddenStages.length === 0;
  $("#hidden-stages-summary").textContent = `已隱藏（${hiddenStages.length}）`;
  $("#hidden-stage-list").innerHTML = hiddenStages.map(itemHtml).join("");
  if (hiddenStages.some((stage) => stage.id === state.stageId)) {
    hiddenGroup.open = true;
  }
}

async function selectStage(nextId) {
  if (nextId === state.stageId) return;
  if (!(await confirmLeavingJob())) return;
  const leavingJob = state.page === "job";
  state.stageId = nextId;
  localStorage.setItem("job-hunt-stage", String(state.stageId));
  renderStages();
  try {
    await refresh();
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    if (leavingJob) {
      state.currentJob = null;
      await setPage(state.previousPage || "jobs");
    }
  }
}

async function loadStages(preferredId) {
  const result = await api("/api/stages");
  state.stages = result.stages;
  if (!state.stages.length) throw new Error("沒有可用的求職階段。");
  const savedId = Number(localStorage.getItem("job-hunt-stage"));
  const chosen = state.stages.find((stage) => stage.id === Number(preferredId))
    || state.stages.find((stage) => stage.id === savedId)
    || state.stages.find((stage) => !stage.is_hidden)
    || state.stages[0];
  state.stageId = chosen.id;
  renderStages();
  localStorage.setItem("job-hunt-stage", String(state.stageId));
}

async function loadSettings() {
  const result = await api("/api/settings");
  state.settings = result.settings;
}

async function refresh({ background = false } = {}) {
  if (!state.stageId) return;
  const [jobsResult, dashboard] = await Promise.all([
    api(`/api/jobs${stageQuery()}`),
    api(`/api/dashboard${stageQuery()}`),
  ]);
  state.jobs = jobsResult.jobs;
  $("#today-label").textContent = `${currentStage().name} · ${formatDate(localDateIso(), { month: "long", day: "numeric", year: "numeric" })}`;
  renderDashboard(dashboard);
  if (background && $(".job-actions[open], #job-filter-dropdown[open]")) return;
  renderJobs();
}

function safeFilenameComponent(value) {
  let cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 60)
    .replace(/[. ]+$/g, "");
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(cleaned)) cleaned = `_${cleaned}`;
  return cleaned;
}

function formattedResumeName(settings, company, position, sourceName) {
  const spaceReplacement = settings.space_replacement;
  const formatComponent = (value) => {
    const component = safeFilenameComponent(value);
    return spaceReplacement ? component.replace(/ /g, spaceReplacement) : component;
  };
  const components = {
    full_name: formatComponent(settings.full_name),
    company: formatComponent(company),
    position: formatComponent(position),
    suffix: formatComponent(settings.suffix),
  };
  const parts = settings.name_order.split(",").map((key) => components[key]).filter(Boolean);
  const dot = sourceName.lastIndexOf(".");
  const extension = dot > 0 ? sourceName.slice(dot).slice(0, 20) : "";
  return `${parts.join(settings.separator).slice(0, 200)}${extension}`;
}

function renderSettingsPage() {
  if (!state.settings) return;
  const settings = state.settings;
  const page = $("#settings-page");
  page.innerHTML = `
    <section class="panel settings-panel">
      <header class="panel-header"><div><div class="panel-heading"><h2>偏好與檔名設定</h2></div><div class="panel-subtitle">設定列表顯示順序、個人資料與履歷上傳時的預設命名方式</div></div></header>
      <div class="panel-body settings-panel-body">
        <form id="settings-form" class="settings-form">
          <label class="settings-display-field">列表主標題顯示順序
            <select name="primary_display">
              <option value="title" ${primaryDisplayMode() === "title" ? "selected" : ""}>職位名稱優先（例如：IT Intern · Conpak）</option>
              <option value="company" ${primaryDisplayMode() === "company" ? "selected" : ""}>公司名稱優先（例如：Conpak · IT Intern）</option>
            </select>
          </label>
          <label class="setting-toggle settings-master-toggle"><input name="rename_cv_enabled" type="checkbox" ${settings.rename_cv_enabled ? "checked" : ""}>預設啟用履歷重新命名</label>
          <fieldset id="cv-naming-options" class="settings-subsettings">
            <legend class="sr-only">履歷檔名選項</legend>
            <label>用家全名<input name="full_name" maxlength="120" value="${escapeHtml(settings.full_name)}" placeholder="例如：LI Tai Man"></label>
            <div class="settings-section-title">檔名元素</div>
            <input type="hidden" name="name_order" value="${escapeHtml(settings.name_order)}">
            <div id="filename-component-builder" class="component-builder"></div>
            <label>元素之間的分隔符<input name="separator" value="${escapeHtml(settings.separator)}" placeholder="_" aria-describedby="separator-hint"></label>
            <label>文字內空格替代符號<input name="space_replacement" value="${escapeHtml(settings.space_replacement)}" placeholder="留空以保留空格" aria-describedby="space-replacement-hint"></label>
            <label>自訂文字內容<input name="suffix" maxlength="32" value="${escapeHtml(settings.suffix)}" placeholder="例如：CV 或 Resume"></label>
            <div class="settings-preview"><div class="settings-preview-label">預覽</div><code id="settings-filename-preview"></code></div>
            <p id="separator-hint" class="form-hint">可使用任何安全字元；Windows、macOS 和 Linux 都無法用「&lt; &gt; : &quot; / \\ | ? *」等字元作檔名分隔符。</p>
            <p id="space-replacement-hint" class="form-hint">套用於姓名、公司、職位和自訂文字；留空則保留各元素內的空格。副檔名會沿用原檔。</p>
          </fieldset>
          <div class="dialog-actions"><button type="submit" class="primary-button">儲存設定</button></div>
        </form>
      </div>
    </section>`;
  const form = $("#settings-form", page);
  const options = $("#cv-naming-options", form);
  const componentOrder = form.elements.name_order;
  renderComponentBuilder(form);
  const updateNameRequirement = () => {
    const enabled = form.elements.rename_cv_enabled.checked;
    options.disabled = !enabled;
    form.elements.full_name.required = enabled && componentOrder.value.split(",").includes("full_name");
  };
  const updatePreview = () => {
    const preview = formattedResumeName({
      full_name: form.elements.full_name.value,
      name_order: componentOrder.value,
      separator: form.elements.separator.value,
      space_replacement: form.elements.space_replacement.value,
      suffix: form.elements.suffix.value,
    }, "Apple", "Software Engineer Intern", "CV.pdf");
    $("#settings-filename-preview", page).textContent = preview;
  };
  form.addEventListener("input", () => {
    state.settingsDirty = true;
    updatePreview();
  });
  form.addEventListener("change", () => {
    state.settingsDirty = true;
    updateNameRequirement();
    updatePreview();
  });
  form.addEventListener("click", (event) => {
    const component = event.target.closest("[data-filename-component]");
    if (!component || Date.now() - state.lastComponentDropAt < 500) return;
    event.preventDefault();
    const order = componentOrder.value ? componentOrder.value.split(",") : [];
    const key = component.dataset.filenameComponent;
    if (order.includes(key)) {
      if (order.length === 1) {
        showNotice("檔名需至少保留一項元素。", true);
        return;
      }
      componentOrder.value = order.filter((item) => item !== key).join(",");
    } else {
      componentOrder.value = [...order, key].join(",");
    }
    renderComponentBuilder(form);
    updateNameRequirement();
    state.settingsDirty = true;
    updatePreview();
  });
  form.addEventListener("dragstart", (event) => {
    const chip = event.target.closest("[data-filename-component]");
    if (!chip || options.disabled) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", chip.dataset.filenameComponent);
  });
  form.addEventListener("dragover", (event) => {
    const zone = event.target.closest("[data-component-zone]");
    if (!zone || options.disabled) return;
    event.preventDefault();
    zone.classList.add("drag-over");
  });
  form.addEventListener("dragleave", (event) => {
    const zone = event.target.closest("[data-component-zone]");
    if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("drag-over");
  });
  form.addEventListener("drop", (event) => {
    const zone = event.target.closest("[data-component-zone]");
    if (!zone || options.disabled) return;
    event.preventDefault();
    const component = event.dataTransfer.getData("text/plain");
    const target = event.target.closest("[data-filename-component]");
    const after = target && event.clientY > target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2;
    zone.classList.remove("drag-over");
    if (!updateFilenameComponentOrder(form, component, zone.dataset.componentZone, target?.dataset.filenameComponent, after)) return;
    state.lastComponentDropAt = Date.now();
    updateNameRequirement();
    state.settingsDirty = true;
    updatePreview();
  });
  form.addEventListener("submit", saveSettings);
  updateNameRequirement();
  updatePreview();
}

function renderComponentBuilder(form) {
  const orderInput = form.elements.name_order;
  const included = orderInput.value ? orderInput.value.split(",") : [];
  const available = FILENAME_COMPONENTS.filter(([key]) => !included.includes(key));
  const button = (key, zone) => {
    const label = FILENAME_COMPONENTS.find(([component]) => component === key)[1];
    return `<button type="button" class="component-chip" draggable="true" data-filename-component="${key}" aria-label="${zone === "included" ? "點擊移出" : "點擊加入"}：${label}">${label}<span aria-hidden="true">${ICONS.grip}</span></button>`;
  };
  const list = (items, zone, emptyText) => `<div class="component-dropzone ${zone === "included" ? "component-included" : "component-available"}" data-component-zone="${zone}">
    ${items.map(([key]) => button(key, zone)).join("") || `<span class="component-empty">${emptyText}</span>`}
  </div>`;
  $("#filename-component-builder", form).innerHTML = `
    <div class="component-list"><div class="component-list-title">檔名會包含（可拖曳排序）</div>${list(included.map((key) => [key]), "included", "拖曳元素到這裡")}</div>
    <div class="component-list"><div class="component-list-title">不包含（可拖入檔名）</div>${list(available, "available", "所有元素已包含")}</div>
    <p class="form-hint component-builder-hint">拖曳按鈕加入、移出或排序；亦可點擊按鈕切換包含狀態。至少保留一項元素。</p>`;
}

function updateFilenameComponentOrder(form, key, zone, targetKey, after) {
  if (!FILENAME_COMPONENTS.some(([component]) => component === key)) return false;
  if (targetKey === key) return false;
  let order = form.elements.name_order.value ? form.elements.name_order.value.split(",") : [];
  if (zone === "available") {
    if (order.includes(key) && order.length === 1) {
      showNotice("檔名需至少保留一項元素。", true);
      return false;
    }
    order = order.filter((component) => component !== key);
  } else if (zone === "included") {
    order = order.filter((component) => component !== key);
    const targetIndex = targetKey ? order.indexOf(targetKey) : -1;
    if (targetIndex < 0) order.push(key);
    else order.splice(targetIndex + (after ? 1 : 0), 0, key);
  } else {
    return false;
  }
  if (order.join(",") === form.elements.name_order.value) return false;
  form.elements.name_order.value = order.join(",");
  renderComponentBuilder(form);
  return true;
}

async function saveSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = {
    rename_cv_enabled: form.elements.rename_cv_enabled.checked,
    primary_display: form.elements.primary_display.value,
  };
  if (data.rename_cv_enabled) {
    data.full_name = form.elements.full_name.value;
    data.name_order = form.elements.name_order.value;
    data.separator = form.elements.separator.value;
    data.space_replacement = form.elements.space_replacement.value;
    data.suffix = form.elements.suffix.value;
  }
  try {
    const result = await api("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    state.settings = result.settings;
    state.settingsDirty = false;
    renderSettingsPage();
    if (state.lastDashboard) renderDashboard(state.lastDashboard);
    renderJobs();
    showNotice("設定已保存。");
  } catch (error) {
    showNotice(error.message, true);
  }
}

function renderDashboard(dashboard) {
  state.lastDashboard = dashboard;
  const stats = dashboard.stats;
  const metrics = [
    { label: "已申請職位", value: stats.applied, foot: `${stats.total} 個職位記錄`, icon: ICONS.send },
    { label: "已收到回覆", value: stats.responses, foot: "包括面試、Offer 及拒絕", icon: ICONS.inbox },
    { label: "面試中", value: state.jobs.filter((job) => job.status === "interviewing").length, foot: "目前進行中的面試", icon: ICONS.clock },
    { label: "已獲 Offer", value: stats.offers, foot: "此求職階段的 Offer", icon: ICONS.checkCircle },
  ];
  const metricFilters = ["applied_any", "responses", "interviewing", "offer"];
  const metricHtml = metrics.map((item, index) => `
    <button type="button" class="stat-card" data-job-filter="${metricFilters[index]}" aria-label="查看${item.label}：${item.value} 個職位">
      <div class="stat-card-top">
        <div class="stat-label">${item.label}</div>
        <span class="stat-icon">${item.icon}</span>
      </div>
      <div class="stat-value">${item.value}</div>
      <div class="stat-foot">${item.foot}</div>
    </button>`).join("");
  const upcoming = dashboard.upcoming;
  const upcomingLimit = 5;
  const visibleUpcoming = state.showAllUpcoming ? upcoming : upcoming.slice(0, upcomingLimit);
  const upcomingToggleHtml = upcoming.length > upcomingLimit
    ? `<button type="button" class="panel-footer-toggle" data-toggle-upcoming>${state.showAllUpcoming ? `收合為 ${upcomingLimit} 項` : `顯示其餘 ${upcoming.length - upcomingLimit} 項`}</button>`
    : "";
  const upcomingHtml = upcoming.length ? `${visibleUpcoming.map((event) => {
    const date = shortDate(eventDate(event));
    const tag = event.kind === "interview" ? "面試" : "Take-home test";
    return `
      <div class="upcoming-row" data-open-job="${event.job_id}" tabindex="0" role="button">
        <div class="date-block"><div class="date-month">${date.month}</div><div class="date-day">${date.day}</div></div>
        <div class="row-main"><div class="row-title">${escapeHtml(event.title)}</div>
          <div class="row-meta">${escapeHtml(event.company)} · ${escapeHtml(event.job_title)}${event.kind === "interview" && event.interview_time ? ` · ${escapeHtml(event.interview_time)}` : ""}${event.kind === "interview" && event.interview_format ? ` · ${escapeHtml(event.interview_format)}` : ""}${event.kind === "test" && event.sent_on ? ` · 發出 ${formatDate(event.sent_on, { month: "short", day: "numeric" })}` : ""}</div></div>
        <span class="type-tag ${event.kind === "test" ? "test" : ""}">${tag}</span>
      </div>`;
  }).join("")}${upcomingToggleHtml}` : `<div class="empty-state">
      <div class="empty-icon">${ICONS.clock}</div>
      <div>暫時沒有即將到來的面試或測驗限期。${state.jobs.length ? "" : "<br>先新增職位，即可加入評估日期。"}</div>
      <div class="empty-actions">${state.jobs.length
        ? `<button type="button" class="secondary-button" data-open-assessment>${ICONS.plus}<span>新增評估</span></button>`
        : `<button type="button" class="primary-button" data-new-job>${ICONS.plus}<span>新增第一個職位</span></button>`}</div>
    </div>`;
  const recent = [...state.jobs].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const recentHtml = recent.length ? recent.map((job) => {
    const { primary, secondary } = jobDisplayPair(job);
    return `
    <div class="recent-row" data-open-job="${job.id}" tabindex="0" role="button">
      <div class="recent-company">${escapeHtml(job.company.slice(0, 1))}</div>
      <div class="row-main"><div class="row-title">${escapeHtml(primary)}</div><div class="row-meta">${escapeHtml(secondary)} · ${job.applied_on ? `申請於 ${formatDate(job.applied_on, { month: "short", day: "numeric" })}` : "尚未申請"}</div></div>
      ${statusPill(job.status)}
    </div>`;
  }).join("") : `<div class="empty-state">
      <div class="empty-icon">${ICONS.plus}</div>
      <div>新增第一個職位，開始追蹤申請進度。</div>
      <div class="empty-actions"><button type="button" class="primary-button" data-new-job>${ICONS.plus}<span>新增第一個職位</span></button></div>
    </div>`;

  $("#dashboard-page").innerHTML = `
    <div class="stats-grid">${metricHtml}</div>
    <div class="dashboard-grid">
      <section class="panel">
        <header class="panel-header"><div><div class="panel-heading"><h2>即將到來</h2><span class="count-pill">${upcoming.length}</span></div><div class="panel-subtitle">面試安排與測驗限期</div></div><button type="button" class="panel-action" data-open-assessment ${state.jobs.length ? "" : "disabled"}>新增評估</button></header>
        <div class="panel-body">${upcomingHtml}</div>
      </section>
      <section class="panel">
        <header class="panel-header"><div><div class="panel-heading"><h2>最近更新</h2></div><div class="panel-subtitle">此階段最近處理的職位</div></div><button class="panel-action" data-go-jobs>查看全部</button></header>
        <div class="panel-body">${recentHtml}</div>
      </section>
    </div>`;
}

function resolveMetricFilter(key) {
  if (key === "applied_any") return Object.keys(STATUS_LABELS).filter((status) => status !== "saved");
  if (key === "responses") return ["interviewing", "offer", "rejected"];
  return STATUS_LABELS[key] ? [key] : [];
}

function clearJobFilters() {
  state.jobFilters = [];
  const searchInput = $("#job-search");
  if (searchInput) searchInput.value = "";
  const dropdown = $("#job-filter-dropdown");
  if (dropdown) dropdown.open = false;
  renderJobs();
}

function renderJobs() {
  const search = ($("#job-search")?.value || "").trim().toLocaleLowerCase();
  const selectedFilters = state.jobFilters;
  const hasFilters = Boolean(search) || selectedFilters.length > 0;
  const statusCounts = state.jobs.reduce((acc, job) => {
    acc[job.status] = (acc[job.status] || 0) + 1;
    return acc;
  }, {});
  const filtered = state.jobs.filter((job) => {
    const matchesText = !search || [job.company, job.title, job.platform].some((value) =>
      String(value || "").toLocaleLowerCase().includes(search)
    );
    const matchesStatus = !selectedFilters.length || selectedFilters.includes(job.status);
    return matchesText && matchesStatus;
  });
  const rows = filtered.length ? filtered.map((job) => {
    const { primary, secondary } = jobDisplayPair(job);
    return `
    <tr data-open-job="${job.id}" tabindex="0">
      <td><div class="company-cell"><span class="company-initial">${escapeHtml(job.company.slice(0, 1))}</span><div class="company-meta"><a class="company-link" href="#" data-open-job="${job.id}">${escapeHtml(primary)}</a><div class="job-title-cell">${escapeHtml(secondary)}</div></div><span class="row-open-hint" aria-hidden="true">開啟</span></div></td>
      <td>${escapeHtml(job.platform || "—")}</td>
      <td>${job.applied_on ? formatDate(job.applied_on) : "—"}</td>
      <td class="status-cell">${statusSelect(job)}</td>
      <td>${job.event_count ? `${job.event_count} 項` : "—"}</td>
      <td class="job-actions-cell"><details class="job-actions" data-job-actions>
        <summary aria-label="更多職位操作" title="更多操作">${ICONS.more}</summary>
        <div class="job-actions-menu">
          <button type="button" data-open-job="${job.id}">查看詳情</button>
          <div class="job-actions-divider" role="separator"></div>
          <button type="button" class="danger-action" data-delete-job="${job.id}">刪除職位</button>
        </div>
      </details></td>
    </tr>`;
  }).join("") : `<tr><td class="table-empty" colspan="6"><strong>${state.jobs.length ? "找不到符合條件的職位" : "這個階段尚未有職位"}</strong><div>${state.jobs.length ? "試試其他關鍵字或篩選條件。" : "新增職位記錄，即可整理申請進度與文件。"}</div><div class="table-empty-actions">${state.jobs.length
      ? `<button type="button" class="secondary-button" data-clear-job-filters>清除搜尋與篩選</button>`
      : `<button type="button" class="primary-button" data-new-job>${ICONS.plus}<span>新增第一個職位</span></button>`}</div></td></tr>`;
  const page = $("#jobs-page");
  if (!$("#job-search", page)) {
    page.innerHTML = `
      <div class="jobs-toolbar"><span class="jobs-count" id="jobs-count"></span><div class="jobs-controls">
        <button type="button" id="clear-job-filters" class="text-button clear-filters-button" hidden>清除篩選</button>
        <input id="job-search" class="search-input" type="search" placeholder="搜尋公司、職位或招聘平台" aria-label="搜尋職位">
        <details id="job-filter-dropdown" class="filter-dropdown">
          <summary class="filter-trigger" aria-label="按狀態篩選">
            <span id="job-filter-label">所有狀態</span>
            ${ICONS.chevronDown}
          </summary>
          <div class="filter-menu" role="group" aria-label="篩選狀態">
            ${Object.entries(STATUS_LABELS).map(([key, label]) => `
              <label class="filter-option">
                <input type="checkbox" value="${key}" data-status-checkbox>
                <span class="filter-option-label">${label}</span>
                <span class="filter-option-count" data-status-count="${key}">0</span>
              </label>`).join("")}
            <div class="filter-menu-footer">
              <button type="button" id="clear-status-filter" class="text-button" disabled>清除勾選</button>
            </div>
          </div>
        </details></div></div>
      <div class="jobs-table-wrap"><table class="jobs-table"><thead><tr><th id="jobs-primary-heading">職位 / 公司</th><th>招聘平台</th><th>申請日期</th><th>進度</th><th>評估日期</th><th><span class="sr-only">操作</span></th></tr></thead><tbody id="jobs-body"></tbody></table></div>`;
    $("#job-search", page).addEventListener("input", renderJobs);
    const dropdown = $("#job-filter-dropdown", page);
    dropdown.addEventListener("change", (event) => {
      if (!event.target.matches("[data-status-checkbox]")) return;
      state.jobFilters = $$("[data-status-checkbox]:checked", dropdown).map((input) => input.value);
      renderJobs();
    });
    dropdown.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && dropdown.open) {
        dropdown.open = false;
        $("summary", dropdown).focus();
      }
    });
    $("#clear-status-filter", page).addEventListener("click", () => {
      state.jobFilters = [];
      renderJobs();
    });
    $("#clear-job-filters", page).addEventListener("click", clearJobFilters);
    $("#jobs-body", page).addEventListener("change", (event) => {
      const select = event.target.closest("[data-status-select]");
      if (select) updateJobStatus(select);
    });
  }
  const filterLabel = selectedFilters.length === 0
    ? "所有狀態"
    : selectedFilters.length === 1
      ? STATUS_LABELS[selectedFilters[0]] || "狀態 (1)"
      : `狀態 (${selectedFilters.length})`;
  $("#job-filter-label", page).textContent = filterLabel;
  $("#job-filter-dropdown", page).classList.toggle("is-active", selectedFilters.length > 0);
  $$("[data-status-checkbox]", page).forEach((checkbox) => {
    checkbox.checked = selectedFilters.includes(checkbox.value);
  });
  Object.keys(STATUS_LABELS).forEach((key) => {
    const countEl = $(`[data-status-count="${key}"]`, page);
    if (countEl) countEl.textContent = String(statusCounts[key] || 0);
  });
  $("#clear-status-filter", page).disabled = selectedFilters.length === 0;
  $("#clear-job-filters", page).hidden = !hasFilters;
  $("#jobs-count").textContent = `${filtered.length} / ${state.jobs.length} 個職位`;
  const heading = $("#jobs-primary-heading", page);
  if (heading) heading.textContent = primaryDisplayMode() === "company" ? "公司 / 職位" : "職位 / 公司";
  $("#jobs-body").innerHTML = rows;
}

function jobFormValues(job = {}) {
  if (job.id) {
    const fields = [
      ["company", "公司名稱"],
      ["title", "職位名稱"],
      ["platform", "招聘平台"],
      ["url", "職位連結"],
      ["status", "申請進度"],
      ["applied_on", "申請日期"],
      ["notes", "備註"],
    ];
    return `<section class="job-detail-fields" id="job-fields">${fields.map(([key, label]) => `
      <article class="job-detail-field" id="field-${key}">
        <div class="job-detail-field-heading"><div class="job-detail-label">${label}</div><button type="button" class="field-edit-button" data-edit-field="${key}">修改</button></div>
        <div class="job-detail-value">${renderFieldValue(job, key)}</div>
      </article>`).join("")}</section>`;
  }
  return `
    <form id="job-form" class="job-form">
      <div class="job-form-grid">
        <label>公司名稱<input name="company" required maxlength="160" value="${escapeHtml(job.company)}" placeholder="例如：Acme"></label>
        <label>職位名稱<input name="title" required maxlength="160" value="${escapeHtml(job.title)}" placeholder="例如：Software Engineer Intern"></label>
        <label>招聘平台<input name="platform" maxlength="100" value="${escapeHtml(job.platform)}" placeholder="例如：LinkedIn、公司網站"></label>
        <label>職位連結<input name="url" type="url" value="${escapeHtml(job.url)}" placeholder="https://..."></label>
        <label>申請進度<select name="status">${Object.entries(STATUS_LABELS).map(([key, label]) => `<option value="${key}" ${job.status === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        <label>申請日期<input name="applied_on" type="date" value="${escapeHtml(job.applied_on)}"></label>
        <label class="field-full">備註<textarea name="notes" maxlength="10000" placeholder="職位要求、聯絡人或申請備忘">${escapeHtml(job.notes)}</textarea></label>
      </div>
      <div class="dialog-actions">
        <button type="button" class="secondary-button" data-close-job>關閉</button>
        <button type="submit" class="primary-button">${job.id ? "儲存變更" : "建立職位"}</button>
      </div>
    </form>`;
}

function renderFieldValue(job, field) {
  if (field === "status") return statusPill(job.status);
  if (field === "applied_on") return job.applied_on ? escapeHtml(formatDate(job.applied_on)) : `<span class="field-empty">尚未設定</span>`;
  if (field === "url") {
    return job.url
      ? `<a class="job-link" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(job.url)}</span>${ICONS.external}</a>`
      : `<span class="field-empty">尚未設定</span>`;
  }
  const value = job[field];
  if (!value) return `<span class="field-empty">尚未設定</span>`;
  return `<span class="${field === "notes" ? "job-detail-notes" : ""}">${escapeHtml(value)}</span>`;
}

function renderFieldEditor(field, job) {
  const value = job[field] || "";
  let control;
  if (field === "status") {
    control = `<select name="${field}">${Object.entries(STATUS_LABELS).map(([key, label]) => `<option value="${key}" ${value === key ? "selected" : ""}>${label}</option>`).join("")}</select>`;
  } else if (field === "notes") {
    control = `<textarea name="${field}" maxlength="10000">${escapeHtml(value)}</textarea>`;
  } else {
    const types = { url: "url", applied_on: "date" };
    const limits = { company: 160, title: 160, platform: 100 };
    const required = field === "company" || field === "title" ? "required" : "";
    const maxlength = limits[field] ? `maxlength="${limits[field]}"` : "";
    control = `<input name="${field}" type="${types[field] || "text"}" value="${escapeHtml(value)}" ${required} ${maxlength}>`;
  }
  return `<form class="field-edit-form" data-field-form="${field}">
    ${control}
    <div class="field-edit-actions"><button type="submit" class="primary-button">保存</button><button type="button" class="secondary-button" data-cancel-field>取消</button></div>
  </form>`;
}

function updateFieldDirty(form) {
  const field = form.dataset.fieldForm;
  const original = form.dataset.originalValue;
  const current = new FormData(form).get(field) || "";
  state.activeFieldDirty = String(current) !== original;
  const notice = $(`#field-${field} .field-unsaved`);
  if (notice) notice.hidden = !state.activeFieldDirty;
}

async function saveJobField(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const field = form.dataset.fieldForm;
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await api(`/api/jobs/${state.editingJobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    state.activeField = null;
    state.activeFieldDirty = false;
    await refresh();
    await openJob(result.job.id);
    showNotice("欄位已保存。");
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function startFieldEdit(field) {
  if (state.activeFieldDirty) {
    const confirmed = await showConfirmDialog({
      eyebrow: "尚未保存",
      title: "放棄目前欄位修改？",
      message: "目前欄位有尚未保存的修改。切換至其他欄位後，變更將不會儲存。",
      confirmLabel: "放棄並切換",
      cancelLabel: "繼續編輯",
    });
    if (!confirmed) return;
  }
  const job = state.currentJob;
  if (!job || !$(`#field-${field}`)) return;
  state.activeField = field;
  state.activeFieldDirty = false;
  renderJobFields();
  const form = $(`[data-field-form="${field}"]`);
  $("[name]", form).focus();
}

async function cancelFieldEdit() {
  if (state.activeFieldDirty) {
    const confirmed = await showConfirmDialog({
      eyebrow: "尚未保存",
      title: "放棄欄位修改？",
      message: "這個欄位有尚未保存的修改，取消後將還原為原本內容。",
      confirmLabel: "放棄修改",
      cancelLabel: "繼續編輯",
    });
    if (!confirmed) return;
  }
  state.activeField = null;
  state.activeFieldDirty = false;
  renderJobFields();
}

function renderJobFields() {
  const fields = $("#job-fields");
  const job = state.currentJob;
  if (!fields || !job) return;
  fields.innerHTML = ["company", "title", "platform", "url", "status", "applied_on", "notes"].map((key) => {
    const labels = {
      company: "公司名稱",
      title: "職位名稱",
      platform: "招聘平台",
      url: "職位連結",
      status: "申請進度",
      applied_on: "申請日期",
      notes: "備註",
    };
    const editing = state.activeField === key;
    return `<article class="job-detail-field" id="field-${key}">
      <div class="job-detail-field-heading"><div class="job-detail-label">${labels[key]}${editing ? `<span class="field-unsaved" hidden>尚未保存</span>` : ""}</div>${editing ? "" : `<button type="button" class="field-edit-button" data-edit-field="${key}">修改</button>`}</div>
      <div class="job-detail-value">${editing ? renderFieldEditor(key, job) : renderFieldValue(job, key)}</div>
    </article>`;
  }).join("");
  const form = $("[data-field-form]", fields);
  if (form) {
    const field = form.dataset.fieldForm;
    form.dataset.originalValue = String(job[field] || "");
    form.addEventListener("input", () => updateFieldDirty(form));
    form.addEventListener("change", () => updateFieldDirty(form));
    form.addEventListener("submit", saveJobField);
  }
}

function renderEvents(events) {
  if (!events.length) return `<div class="empty-inline">尚未加入面試或測驗。</div>`;
  return events.map((event) => {
    const dates = event.kind === "interview"
      ? `${formatDate(event.event_date)}${event.interview_time ? ` · ${event.interview_time}` : ""}${event.interview_format ? ` · ${event.interview_format}` : ""}`
      : `發出：${formatDate(event.sent_on)}　截止：${formatDate(event.due_date)}`;
    return `<article class="detail-item">
      <div class="detail-item-top"><div class="detail-item-title">${escapeHtml(event.title)} <span class="type-tag ${event.kind === "test" ? "test" : ""}">${event.kind === "interview" ? "面試" : "測驗"}</span></div><button class="mini-action" data-delete-event="${event.id}" aria-label="刪除評估日期">刪除</button></div>
      <div class="detail-item-meta">${escapeHtml(dates)}</div>${event.details ? `<div class="detail-item-meta">${escapeHtml(event.details)}</div>` : ""}</article>`;
  }).join("");
}

function renderDocuments(documents) {
  if (!documents.length) return `<div class="empty-inline">尚未儲存文件，例如 CV 或作品集。</div>`;
  return documents.map((document) => `<article class="detail-item">
    <div class="detail-item-top"><div><a class="file-name" href="/api/documents/${document.id}" download>${escapeHtml(document.original_name)}</a> <span class="type-tag">${document.document_type === "resume" ? "履歷" : "其他"}</span></div><button class="mini-action" data-delete-document="${document.id}" aria-label="刪除文件">刪除</button></div>
    <div class="detail-item-meta">已儲存於本機 · ${formatDate(document.uploaded_at.slice(0, 10))}</div></article>`).join("");
}

function renderHistory(history) {
  if (!history.length) return `<div class="empty-inline">沒有找到其他求職階段的同公司記錄。</div>`;
  return history.map((job) => `<article class="history-card">
    <div><div class="history-title">${escapeHtml(job.stage_name)} · ${escapeHtml(job.title)}</div>
      <div class="history-meta">${escapeHtml(STATUS_LABELS[job.status] || job.status)}${job.applied_on ? ` · 申請於 ${formatDate(job.applied_on)}` : ""}${job.platform ? ` · ${escapeHtml(job.platform)}` : ""}</div>
      ${job.notes ? `<div class="history-extra">${escapeHtml(job.notes)}</div>` : ""}
      ${job.url ? `<div class="history-extra"><a class="job-link" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer"><span>查看招聘連結</span>${ICONS.external}</a></div>` : ""}
    </div><button class="secondary-button" data-open-job="${job.id}">開啟記錄</button>
    </article>`).join("");
}

async function openJob(jobId = null) {
  if (jobId === null) {
    const job = { status: "saved" };
    state.currentJob = job;
    $("#job-dialog-content").innerHTML = `<div class="dialog-content">
      <header class="dialog-heading"><div><div class="eyebrow">${escapeHtml(currentStage().name)}</div><h2>新增職位</h2></div><button class="icon-button" data-close-job aria-label="關閉">${ICONS.close}</button></header>
      ${jobFormValues(job)}
    </div>`;
    $("#job-dialog").showModal();
    bindJobDialog(job);
    return;
  }
  if (!(await confirmLeavingJob())) return;
  if ($("#job-dialog").open) $("#job-dialog").close();
  if (state.page !== "job") state.previousPage = state.page;
  state.editingJobId = jobId;
  state.activeField = null;
  state.activeFieldDirty = false;
  const result = await api(`/api/jobs/${jobId}`);
  const job = result.job;
  state.currentJob = job;
  const content = $("#job-page");
  content.innerHTML = `<div class="job-detail-content">
    <header class="job-page-header">
      <button type="button" class="back-button" data-back-to-jobs>${ICONS.arrowLeft}<span>返回${state.previousPage === "dashboard" ? "總覽" : "所有職位"}</span></button>
      <div class="job-page-heading"><div class="eyebrow">${escapeHtml(currentStageName(job.stage_id))}</div><h2>${escapeHtml(job.company)} · ${escapeHtml(job.title)}</h2></div>
    </header>
    ${job.id && job.status === "expired" ? `<div class="notice" style="margin:0 0 15px">這筆申請超過「${escapeHtml(job.stage_name)}」設定的 ${job.expiry_days} 日仍未結案，因此已自動標記逾期失敗。若實際進度不同，請修改「申請進度」欄位。</div>` : ""}
    ${jobFormValues(job)}
    ${job.id ? `
      <div class="detail-sections">
        <section class="detail-section"><h3>面試與測驗<span class="section-count">${job.events.length} 項</span></h3>
          <div class="detail-list" id="event-list">${renderEvents(job.events)}</div>
          <form id="event-form" class="inline-form">
            <label>類型<select name="kind"><option value="interview">面試</option><option value="test">Take-home test</option></select></label>
            <label>項目名稱<input name="title" required maxlength="160" placeholder="例如：第一輪面試"></label>
            <div class="inline-form-row" data-event-dates></div>
            <div data-event-format></div>
            <label>資訊 / 備註<textarea name="details" maxlength="3000" placeholder="面試形式、測驗說明等"></textarea></label>
            <button type="submit" class="primary-button">新增日期</button>
          </form>
        </section>
        <section class="detail-section"><div class="detail-section-heading"><h3>職位文件<span class="section-count">${job.documents.length} 個檔案</span></h3><button type="button" class="secondary-button folder-button" id="open-document-folder">開啟資料夾</button></div>
          <div class="detail-list" id="document-list">${renderDocuments(job.documents)}</div>
          <button type="button" class="secondary-button add-document-button" data-add-document>${ICONS.plus}<span>新增文件</span></button>
        </section>
        <section class="detail-section history-section"><h3>同公司過往申請<span class="section-count">其他階段</span></h3>
          <div class="detail-list" id="history-list"><div class="empty-inline">載入過往申請記錄中…</div></div>
        </section>
      </div>` : ""}
  </div>`;
  setPage("job");
  bindJobDialog(job);
  if (job.id) {
    loadHistory(job.id);
    updateEventFields();
  }
}

function currentStageName(stageId) {
  return state.stages.find((stage) => stage.id === stageId)?.name || "其他求職階段";
}

async function loadHistory(jobId) {
  try {
    const result = await api(`/api/jobs/${jobId}/history`);
    const list = $("#history-list");
    if (list && state.editingJobId === jobId) list.innerHTML = renderHistory(result.history);
  } catch (error) {
    const list = $("#history-list");
    if (list && state.editingJobId === jobId) list.innerHTML = `<div class="empty-inline">無法載入過往記錄：${escapeHtml(error.message)}</div>`;
  }
}

function updateEventFormFields(form) {
  if (!form) return;
  const kind = form.elements.kind.value;
  const dates = $("[data-event-dates]", form);
  const format = $("[data-event-format]", form);
  if (!dates || !format) return;
  dates.innerHTML = kind === "interview"
    ? `<label>面試日期<input name="event_date" type="date" required></label><label>面試時間<input name="interview_time" type="time"></label>`
    : `<label>測驗發出日期<input name="sent_on" type="date"></label><label>測驗截止日期<input name="due_date" type="date"></label>`;
  format.innerHTML = kind === "interview"
    ? `<label>面試形式／類型<select name="interview_format" required>
        <option value="">請選擇</option>
        <option value="實體面試">實體面試</option><option value="視像面試">視像面試</option><option value="電話面試">電話面試</option>
        <option value="APT Test">APT Test</option><option value="One Way Interview">One Way Interview</option>
        <option value="Coding Interview">Coding Interview</option><option value="Group Interview">Group Interview</option>
        <option value="other">其他</option>
      </select></label>
      <div data-other-interview-format hidden><label>請輸入其他形式／類型<input name="interview_format_other" maxlength="120" placeholder="輸入面試形式或類型"></label></div>`
    : "";
  updateOtherInterviewFormat(form);
}

function updateOtherInterviewFormat(form = $("#event-form")) {
  if (!form) return;
  const otherField = $("[data-other-interview-format]", form);
  if (!otherField) return;
  const showOther = form.elements.interview_format.value === "other";
  otherField.hidden = !showOther;
  form.elements.interview_format_other.required = showOther;
}

function updateEventFields() {
  updateEventFormFields($("#event-form"));
}

function openAssessmentDialog() {
  if (!state.jobs.length) {
    showNotice("這個階段尚未有職位，請先新增職位後再加入評估。", true);
    return;
  }
  const form = $("#assessment-form");
  form.reset();
  const select = $("#assessment-job-select");
  select.innerHTML = state.jobs.map((job) => (
    `<option value="${job.id}">${escapeHtml(jobOptionLabel(job))}</option>`
  )).join("");
  updateEventFormFields(form);
  $("#assessment-dialog").showModal();
  select.focus();
}

function bindAssessmentDialog() {
  const form = $("#assessment-form");
  form.addEventListener("change", (event) => {
    if (event.target.name === "kind") updateEventFormFields(form);
    if (event.target.name === "interview_format") updateOtherInterviewFormat(form);
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const jobId = data.job_id;
    delete data.job_id;
    if (!jobId) {
      showNotice("請先選擇對應的職位。", true);
      return;
    }
    if (data.kind === "interview" && data.interview_format === "other") {
      data.interview_format = data.interview_format_other.trim();
    }
    delete data.interview_format_other;
    try {
      await api(`/api/jobs/${jobId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      $("#assessment-dialog").close();
      await refresh();
      showNotice("評估日期已新增。");
    } catch (error) {
      showNotice(error.message, true);
    }
  });
  $("#assessment-dialog").addEventListener("click", (event) => {
    if (event.target === $("#assessment-dialog")) $("#assessment-dialog").close();
  });
}

function openDocumentDialog() {
  const form = $("#document-form");
  form.reset();
  $("#selected-file").textContent = "尚未選擇檔案";
  $("#save-document").disabled = true;
  $("#document-error").hidden = true;
  $("#document-error").textContent = "";
  $("#rename-cv").checked = state.settings.rename_cv_enabled;
  $("#rename-cv").disabled = !state.settings.full_name;
  updateUploadPreview();
  $("#document-dialog").showModal();
}

function updateUploadPreview() {
  const isResume = $("#document-type").value === "resume";
  const renameEnabled = isResume && $("#rename-cv").checked;
  const file = $("#document-file").files[0];
  const preview = $("#resume-filename-preview");
  const missingName = isResume && !state.settings.full_name;
  $("#resume-options").hidden = !isResume;
  $("#resume-name-required").hidden = !missingName;
  preview.hidden = !renameEnabled || !file || file.size > 25 * 1024 * 1024 || missingName;
  if (!preview.hidden) {
    preview.textContent = `重新命名預覽：${formattedResumeName(
      state.settings, state.currentJob.company, state.currentJob.title, file.name
    )}`;
  }
}

function bindDocumentDialog() {
  $("#document-file").addEventListener("change", (event) => {
    const file = event.target.files[0];
    const submit = $("#save-document");
    const error = $("#document-error");
    if (file && file.size > 25 * 1024 * 1024) {
      $("#selected-file").textContent = `${file.name} 超過 25 MB 上限`;
      submit.disabled = true;
      error.textContent = "文件超過 25 MB 上限，請選擇較小的檔案。";
      error.hidden = false;
      updateUploadPreview();
      return;
    }
    $("#selected-file").textContent = file?.name || "尚未選擇檔案";
    submit.disabled = !file;
    error.hidden = true;
    error.textContent = "";
    updateUploadPreview();
  });
  $("#choose-file").addEventListener("click", () => $("#document-file").click());
  $("#document-type").addEventListener("change", updateUploadPreview);
  $("#rename-cv").addEventListener("change", updateUploadPreview);
  $("#document-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = $("#document-file").files[0];
    const jobId = state.editingJobId;
    if (!file || !jobId) return;
    if (file.size > 25 * 1024 * 1024) {
      $("#document-error").textContent = "文件超過 25 MB 上限，請選擇較小的檔案。";
      $("#document-error").hidden = false;
      return;
    }
    const data = new FormData();
    data.append("file", file);
    data.append("document_type", $("#document-type").value);
    data.append("rename_cv", $("#rename-cv").checked ? "true" : "false");
    $("#save-document").disabled = true;
    try {
      const result = await api(`/api/jobs/${jobId}/documents`, { method: "POST", body: data });
      $("#document-dialog").close();
      await refresh();
      await openJob(jobId);
      showNotice(`文件已儲存在本機：${result.document.original_name}`);
    } catch (error) {
      $("#document-error").textContent = error.message;
      $("#document-error").hidden = false;
      $("#save-document").disabled = false;
    }
  });
}

function bindJobDialog(job) {
  $("#job-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const result = await api(job.id ? `/api/jobs/${job.id}` : "/api/jobs", {
        method: job.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(job.id ? data : { ...data, stage_id: state.stageId }),
      });
      state.activeFieldDirty = false;
      state.editingJobId = result.job.id;
      await refresh();
      await openJob(result.job.id);
      showNotice(job.id ? "職位資料已儲存。" : "職位已新增。");
    } catch (error) {
      showNotice(error.message, true);
    }
  });
  $("#job-fields")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-field]");
    if (edit) startFieldEdit(edit.dataset.editField);
    if (event.target.closest("[data-cancel-field]")) cancelFieldEdit();
  });
  $("#event-form")?.addEventListener("change", (event) => {
    if (event.target.name === "kind") updateEventFields();
    if (event.target.name === "interview_format") updateOtherInterviewFormat();
  });
  $("#event-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (data.kind === "interview" && data.interview_format === "other") {
      data.interview_format = data.interview_format_other.trim();
    }
    delete data.interview_format_other;
    try {
      await api(`/api/jobs/${job.id}/events`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      await refresh();
      await openJob(job.id);
      showNotice("評估日期已新增。");
    } catch (error) {
      showNotice(error.message, true);
    }
  });
  $("[data-add-document]")?.addEventListener("click", openDocumentDialog);
  $("#open-document-folder")?.addEventListener("click", async () => {
    try {
      await api(`/api/jobs/${job.id}/documents/open-folder`, { method: "POST" });
      showNotice("已在本機檔案管理員開啟這個職位的文件資料夾。");
    } catch (error) {
      showNotice(error.message, true);
    }
  });
}

async function openStageDialog(stage = null) {
  state.editingStageId = stage?.id || null;
  $("#stage-dialog-title").textContent = stage ? "階段設定" : "新增階段";
  const form = $("#stage-form");
  form.elements.name.value = stage?.name || "";
  form.elements.expiry_days.value = stage?.expiry_days || 120;
  const hiddenField = $("#stage-hidden-field");
  hiddenField.hidden = !stage;
  const hiddenCheckbox = form.elements.is_hidden;
  hiddenCheckbox.checked = Boolean(stage?.is_hidden);
  const visibleCount = state.stages.filter((item) => !item.is_hidden).length;
  const isOnlyVisible = Boolean(stage && !stage.is_hidden && visibleCount <= 1);
  hiddenCheckbox.disabled = isOnlyVisible;
  hiddenField.title = isOnlyVisible ? "至少需要保留一個顯示中的求職階段" : "";
  $("#stage-dialog").showModal();
}

async function saveStage(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = {
    name: form.elements.name.value,
    expiry_days: form.elements.expiry_days.value,
  };
  if (state.editingStageId) {
    data.is_hidden = Boolean(form.elements.is_hidden.checked);
  }
  try {
    const path = state.editingStageId ? `/api/stages/${state.editingStageId}` : "/api/stages";
    const result = await api(path, {
      method: state.editingStageId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const nextId = state.editingStageId ? state.stageId : result.stage.id;
    await loadStages(nextId);
    $("#stage-dialog").close();
    await refresh();
    showNotice(state.editingStageId ? "階段設定已更新。" : "新求職階段已建立。");
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function handleClick(event) {
  $$(".job-actions[open], #job-filter-dropdown[open]").forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  const closeJob = event.target.closest("[data-close-job]");
  if (closeJob) {
    closeJobDialog();
    return;
  }
  const closeStage = event.target.closest("[data-close-stage]");
  if (closeStage) {
    $("#stage-dialog").close();
    return;
  }
  if (event.target.closest("[data-close-document]")) {
    $("#document-dialog").close();
    return;
  }
  if (event.target.closest("[data-close-assessment]")) {
    $("#assessment-dialog").close();
    return;
  }
  if (event.target.closest("[data-open-assessment]")) {
    openAssessmentDialog();
    return;
  }
  const selectStageBtn = event.target.closest("[data-select-stage]");
  if (selectStageBtn) {
    await selectStage(Number(selectStageBtn.dataset.selectStage));
    return;
  }
  const editStageBtn = event.target.closest("[data-edit-stage]");
  if (editStageBtn) {
    const stage = state.stages.find((item) => item.id === Number(editStageBtn.dataset.editStage));
    if (stage) openStageDialog(stage);
    return;
  }
  if (event.target.closest("[data-new-job]")) {
    openJob().catch((error) => showNotice(error.message, true));
    return;
  }
  if (event.target.closest("[data-clear-job-filters]")) {
    clearJobFilters();
    return;
  }
  if (event.target.closest("[data-toggle-upcoming]")) {
    state.showAllUpcoming = !state.showAllUpcoming;
    if (state.lastDashboard) renderDashboard(state.lastDashboard);
    return;
  }
  if (event.target.closest("[data-back-to-jobs]")) {
    setPage(state.previousPage || "jobs");
    return;
  }
  if (event.target.closest("[data-go-jobs]")) {
    setPage("jobs");
    return;
  }
  const metric = event.target.closest("[data-job-filter]");
  if (metric) {
    state.jobFilters = resolveMetricFilter(metric.dataset.jobFilter);
    setPage("jobs");
    renderJobs();
    return;
  }
  const deleteEvent = event.target.closest("[data-delete-event]");
  if (deleteEvent) {
    try {
      await api(`/api/jobs/${state.editingJobId}/events/${deleteEvent.dataset.deleteEvent}`, { method: "DELETE" });
      await refresh();
      await openJob(state.editingJobId);
      showNotice("評估日期已刪除。");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  const deleteDocument = event.target.closest("[data-delete-document]");
  if (deleteDocument) {
    const confirmed = await showConfirmDialog({
      eyebrow: "刪除文件",
      title: "確定刪除這個文件？",
      message: "檔案將從本機儲存空間移除，此操作無法復原。",
      confirmLabel: "刪除文件",
      cancelLabel: "取消",
    });
    if (!confirmed) return;
    try {
      await api(`/api/jobs/${state.editingJobId}/documents/${deleteDocument.dataset.deleteDocument}`, { method: "DELETE" });
      await openJob(state.editingJobId);
      showNotice("文件已刪除。");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  const deleteJob = event.target.closest("[data-delete-job]");
  if (deleteJob) {
    event.preventDefault();
    const job = state.jobs.find((item) => item.id === Number(deleteJob.dataset.deleteJob));
    if (!job) {
      showNotice("找不到要刪除的職位，請重新整理後再試。", true);
      return;
    }
    const confirmed = await showConfirmDialog({
      eyebrow: "刪除職位",
      title: "確定刪除這個職位？",
      message: `將一併刪除「${job.company} · ${job.title}」的面試、測驗及所有文件，且無法復原。`,
      confirmLabel: "刪除職位",
      cancelLabel: "取消",
    });
    if (!confirmed) return;
    try {
      await api(`/api/jobs/${job.id}`, { method: "DELETE" });
      await refresh();
      showNotice("職位及其相關文件已刪除。");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  const openMenuAction = event.target.closest(".job-actions-menu [data-open-job]");
  if (openMenuAction) {
    event.preventDefault();
    const menu = openMenuAction.closest("details");
    if (menu) menu.open = false;
    try {
      await openJob(Number(openMenuAction.dataset.openJob));
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (event.target.closest("[data-job-actions], [data-status-select-wrap]")) return;
  const open = event.target.closest("[data-open-job]");
  if (open) {
    event.preventDefault();
    try {
      await openJob(Number(open.dataset.openJob));
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
}

async function initialize() {
  $("#today-label").textContent = new Intl.DateTimeFormat("zh-HK", { dateStyle: "full" }).format(new Date());
  document.addEventListener("click", handleClick);
  window.addEventListener("beforeunload", (event) => {
    if (state.activeFieldDirty || state.settingsDirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  $("#job-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    closeJobDialog();
  });
  $("#job-dialog").addEventListener("click", (event) => {
    if (event.target === $("#job-dialog")) closeJobDialog();
  });
  $("#document-dialog").addEventListener("click", (event) => {
    if (event.target === $("#document-dialog")) $("#document-dialog").close();
  });
  $("#stage-dialog").addEventListener("click", (event) => {
    if (event.target === $("#stage-dialog")) $("#stage-dialog").close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("[data-job-actions], [data-status-select-wrap]")) return;
    const row = event.target.closest("[data-open-job][tabindex]");
    if (row && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openJob(Number(row.dataset.openJob)).catch((error) => showNotice(error.message, true));
    }
  });
  $("#notice-close").addEventListener("click", hideNotice);
  $$(".nav-link").forEach((button) => button.addEventListener("click", () => setPage(button.dataset.page)));
  $("#add-job").addEventListener("click", () => openJob().catch((error) => showNotice(error.message, true)));
  $("#new-stage").addEventListener("click", () => openStageDialog());
  $("#stage-form").addEventListener("submit", saveStage);
  bindDocumentDialog();
  bindAssessmentDialog();
  try {
    await loadStages();
    await loadSettings();
    await refresh();
    window.setInterval(() => {
      const hasOpenMenu = Boolean($(".job-actions[open], #job-filter-dropdown[open]"));
      if (!document.hidden && !$("#job-dialog").open && !$("#assessment-dialog").open && !$("#confirm-dialog").open && !hasOpenMenu) {
        refresh({ background: true }).catch((error) => showNotice(error.message, true));
      }
    }, 60000);
  } catch (error) {
    showNotice(error.message, true);
  }
}

initialize();
