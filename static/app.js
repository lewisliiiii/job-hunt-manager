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
  page: "dashboard",
  jobFilter: "all",
  editingJobId: null,
  editingStageId: null,
  activeField: null,
  activeFieldDirty: false,
  noticeTimer: null,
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

function showNotice(message, isError = false) {
  const notice = $("#notice");
  notice.textContent = message;
  notice.classList.toggle("error", isError);
  notice.hidden = false;
  clearTimeout(state.noticeTimer);
  state.noticeTimer = setTimeout(() => { notice.hidden = true; }, 4800);
}

function setPage(page) {
  if (page !== state.page && !confirmLeavingJob()) return false;
  state.page = page;
  $("#dashboard-page").hidden = page !== "dashboard";
  $("#jobs-page").hidden = page !== "jobs";
  $("#job-page").hidden = page !== "job";
  $(".topbar").hidden = page === "job";
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.page === (page === "job" ? "jobs" : page)));
  $("#page-title").textContent = page === "dashboard" ? "求職總覽" : "所有職位";
  return true;
}

function confirmLeavingJob() {
  if (state.page !== "job") return true;
  if (state.activeFieldDirty && !window.confirm("這個欄位有尚未保存的修改。要放棄修改並離開嗎？")) {
    return false;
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

function eventDate(event) {
  return event.kind === "interview" ? event.event_date : event.due_date || event.sent_on;
}

async function loadStages(preferredId) {
  const result = await api("/api/stages");
  state.stages = result.stages;
  if (!state.stages.length) throw new Error("沒有可用的求職階段。");
  const savedId = Number(localStorage.getItem("job-hunt-stage"));
  const chosen = state.stages.find((stage) => stage.id === Number(preferredId))
    || state.stages.find((stage) => stage.id === savedId)
    || state.stages[0];
  state.stageId = chosen.id;
  $("#stage-select").innerHTML = state.stages.map((stage) =>
    `<option value="${stage.id}">${escapeHtml(stage.name)}</option>`
  ).join("");
  $("#stage-select").value = String(state.stageId);
  localStorage.setItem("job-hunt-stage", String(state.stageId));
}

async function refresh() {
  if (!state.stageId) return;
  const [jobsResult, dashboard] = await Promise.all([
    api(`/api/jobs${stageQuery()}`),
    api(`/api/dashboard${stageQuery()}`),
  ]);
  state.jobs = jobsResult.jobs;
  $("#today-label").textContent = `${currentStage().name} · ${formatDate(localDateIso(), { month: "long", day: "numeric", year: "numeric" })}`;
  renderDashboard(dashboard);
  renderJobs();
}

function renderDashboard(dashboard) {
  const stats = dashboard.stats;
  const metrics = [
    { label: "已申請職位", value: stats.applied, foot: `${stats.total} 個職位記錄`, icon: "↗", color: "#5c47c4", soft: "#f0edfc" },
    { label: "已收到回覆", value: stats.responses, foot: "包括面試、Offer 及拒絕", icon: "✉", color: "#3d79a2", soft: "#edf5fa" },
    { label: "面試中", value: state.jobs.filter((job) => job.status === "interviewing").length, foot: "目前進行中的面試", icon: "◷", color: "#bd7b28", soft: "#fff5e9" },
    { label: "已獲 Offer", value: stats.offers, foot: "此求職階段的 Offer", icon: "✦", color: "#21865b", soft: "#eaf7f0" },
  ];
  const metricFilters = ["applied_any", "responses", "interviewing", "offer"];
  const metricHtml = metrics.map((item, index) => `
    <button type="button" class="stat-card" data-job-filter="${metricFilters[index]}" aria-label="查看${item.label}：${item.value} 個職位" style="--accent:${item.color};--accent-soft:${item.soft}">
      <span class="stat-icon">${item.icon}</span>
      <div class="stat-label">${item.label}</div>
      <div class="stat-value">${item.value}</div>
      <div class="stat-foot">${item.foot}</div>
    </button>`).join("");
  const upcoming = dashboard.upcoming;
  const upcomingHtml = upcoming.length ? upcoming.map((event) => {
    const date = shortDate(eventDate(event));
    const tag = event.kind === "interview" ? "面試" : "Take-home test";
    return `
      <div class="upcoming-row" data-open-job="${event.job_id}" tabindex="0" role="button">
        <div class="date-block"><div class="date-month">${date.month}</div><div class="date-day">${date.day}</div></div>
        <div class="row-main"><div class="row-title">${escapeHtml(event.title)}</div>
          <div class="row-meta">${escapeHtml(event.company)} · ${escapeHtml(event.job_title)}${event.kind === "interview" && event.interview_time ? ` · ${escapeHtml(event.interview_time)}` : ""}${event.kind === "interview" && event.interview_format ? ` · ${escapeHtml(event.interview_format)}` : ""}${event.kind === "test" && event.sent_on ? ` · 發出 ${formatDate(event.sent_on, { month: "short", day: "numeric" })}` : ""}</div></div>
        <span class="type-tag ${event.kind === "test" ? "test" : ""}">${tag}</span>
      </div>`;
  }).join("") : `<div class="empty-state"><div class="empty-icon">◷</div>暫時沒有即將到來的面試或測驗限期。<br>在職位記錄加入日期後會顯示在這裡。</div>`;
  const recent = [...state.jobs].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const recentHtml = recent.length ? recent.map((job) => `
    <div class="recent-row" data-open-job="${job.id}" tabindex="0" role="button">
      <div class="recent-company">${escapeHtml(job.company.slice(0, 1))}</div>
      <div class="row-main"><div class="row-title">${escapeHtml(job.company)}</div><div class="row-meta">${escapeHtml(job.title)} · ${job.applied_on ? `申請於 ${formatDate(job.applied_on, { month: "short", day: "numeric" })}` : "尚未申請"}</div></div>
      ${statusPill(job.status)}
    </div>`).join("") : `<div class="empty-state"><div class="empty-icon">＋</div>新增第一個職位，開始追蹤申請進度。</div>`;

  $("#dashboard-page").innerHTML = `
    <div class="stats-grid">${metricHtml}</div>
    <div class="dashboard-grid">
      <section class="panel">
        <header class="panel-header"><div><div class="panel-heading"><h2>即將到來</h2><span class="count-pill">${upcoming.length}</span></div><div class="panel-subtitle">面試安排與測驗限期</div></div></header>
        <div class="panel-body">${upcomingHtml}</div>
      </section>
      <section class="panel">
        <header class="panel-header"><div><div class="panel-heading"><h2>最近更新</h2></div><div class="panel-subtitle">此階段最近處理的職位</div></div><button class="panel-action" data-go-jobs>查看全部 →</button></header>
        <div class="panel-body">${recentHtml}</div>
      </section>
    </div>`;
}

function renderJobs() {
  const search = ($("#job-search")?.value || "").trim().toLocaleLowerCase();
  const filter = state.jobFilter;
  const filtered = state.jobs.filter((job) => {
    const matchesText = !search || [job.company, job.title, job.platform].some((value) =>
      String(value || "").toLocaleLowerCase().includes(search)
    );
    const matchesStatus = filter === "all"
      || (filter === "applied_any" && job.status !== "saved")
      || (filter === "responses" && ["interviewing", "offer", "rejected"].includes(job.status))
      || job.status === filter;
    return matchesText && matchesStatus;
  });
  const rows = filtered.length ? filtered.map((job) => `
    <tr data-open-job="${job.id}" tabindex="0">
      <td><div class="company-cell"><span class="company-initial">${escapeHtml(job.company.slice(0, 1))}</span><div><a class="company-link" href="#" data-open-job="${job.id}">${escapeHtml(job.company)}</a><div class="job-title-cell">${escapeHtml(job.title)}</div></div></div></td>
      <td>${escapeHtml(job.platform || "—")}</td>
      <td>${job.applied_on ? formatDate(job.applied_on) : "—"}</td>
      <td>${statusPill(job.status)}</td>
      <td>${job.event_count ? `${job.event_count} 項` : "—"}</td>
      <td class="job-actions-cell"><details class="job-actions" data-job-actions>
        <summary aria-label="更多職位操作" title="更多操作">⋮</summary>
        <div class="job-actions-menu"><button type="button" data-delete-job="${job.id}">刪除職位</button></div>
      </details></td>
    </tr>`).join("") : `<tr><td class="table-empty" colspan="6"><strong>${state.jobs.length ? "找不到符合條件的職位" : "這個階段尚未有職位"}</strong>${state.jobs.length ? "試試其他關鍵字或篩選條件。" : "新增職位記錄，即可整理申請進度與文件。"}</td></tr>`;
  const page = $("#jobs-page");
  if (!$("#job-search", page)) {
    page.innerHTML = `
      <div class="jobs-toolbar"><span class="jobs-count" id="jobs-count"></span><div class="jobs-controls">
        <input id="job-search" class="search-input" type="search" placeholder="搜尋公司、職位或招聘平台" aria-label="搜尋職位">
        <select id="job-filter" class="filter-select" aria-label="按狀態篩選">
          <option value="all">所有狀態</option>
          <option value="applied_any">已申請職位</option>
          <option value="responses">已收到回覆</option>
          ${Object.entries(STATUS_LABELS).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}
        </select></div></div>
      <div class="jobs-table-wrap"><table class="jobs-table"><thead><tr><th>公司 / 職位</th><th>招聘平台</th><th>申請日期</th><th>進度</th><th>評估日期</th><th><span class="sr-only">操作</span></th></tr></thead><tbody id="jobs-body"></tbody></table></div>`;
    $("#job-search", page).addEventListener("input", renderJobs);
    $("#job-filter", page).addEventListener("change", (event) => {
      state.jobFilter = event.target.value;
      renderJobs();
    });
  }
  $("#job-filter", page).value = filter;
  $("#jobs-count").textContent = `${filtered.length} / ${state.jobs.length} 個職位`;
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
      ? `<a class="job-link" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(job.url)} ↗</a>`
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

function startFieldEdit(field) {
  if (state.activeFieldDirty && !window.confirm("這個欄位有尚未保存的修改。要放棄並修改另一個欄位嗎？")) {
    return;
  }
  const job = state.currentJob;
  if (!job || !$(`#field-${field}`)) return;
  state.activeField = field;
  state.activeFieldDirty = false;
  renderJobFields();
  const form = $(`[data-field-form="${field}"]`);
  $("[name]", form).focus();
}

function cancelFieldEdit() {
  if (state.activeFieldDirty && !window.confirm("這個欄位有尚未保存的修改。要放棄修改嗎？")) return;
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
    <div class="detail-item-top"><a class="file-name" href="/api/documents/${document.id}" download>${escapeHtml(document.original_name)}</a><button class="mini-action" data-delete-document="${document.id}" aria-label="刪除文件">刪除</button></div>
    <div class="detail-item-meta">已儲存於本機 · ${formatDate(document.uploaded_at.slice(0, 10))}</div></article>`).join("");
}

function renderHistory(history) {
  if (!history.length) return `<div class="empty-inline">沒有找到其他求職階段的同公司記錄。</div>`;
  return history.map((job) => `<article class="history-card">
    <div><div class="history-title">${escapeHtml(job.stage_name)} · ${escapeHtml(job.title)}</div>
      <div class="history-meta">${escapeHtml(STATUS_LABELS[job.status] || job.status)}${job.applied_on ? ` · 申請於 ${formatDate(job.applied_on)}` : ""}${job.platform ? ` · ${escapeHtml(job.platform)}` : ""}</div>
      ${job.notes ? `<div class="history-extra">${escapeHtml(job.notes)}</div>` : ""}
      ${job.url ? `<div class="history-extra"><a class="job-link" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer">查看招聘連結 ↗</a></div>` : ""}
    </div><button class="secondary-button" data-open-job="${job.id}">開啟記錄</button>
    </article>`).join("");
}

async function openJob(jobId = null) {
  if (jobId === null) {
    const job = { status: "saved" };
    state.currentJob = job;
    $("#job-dialog-content").innerHTML = `<div class="dialog-content">
      <header class="dialog-heading"><div><div class="eyebrow">${escapeHtml(currentStage().name)}</div><h2>新增職位</h2></div><button class="icon-button" data-close-job aria-label="關閉">×</button></header>
      ${jobFormValues(job)}
    </div>`;
    $("#job-dialog").showModal();
    bindJobDialog(job);
    return;
  }
  if (!confirmLeavingJob()) return;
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
      <button type="button" class="back-button" data-back-to-jobs>← 返回${state.previousPage === "dashboard" ? "總覽" : "所有職位"}</button>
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
            <div class="inline-form-row" id="event-dates"></div>
            <div id="event-format"></div>
            <label>資訊 / 備註<textarea name="details" maxlength="3000" placeholder="面試形式、測驗說明等"></textarea></label>
            <button type="submit" class="primary-button">新增日期</button>
          </form>
        </section>
        <section class="detail-section"><div class="detail-section-heading"><h3>職位文件<span class="section-count">${job.documents.length} 個檔案</span></h3><button type="button" class="secondary-button folder-button" id="open-document-folder">開啟資料夾 ↗</button></div>
          <div class="detail-list" id="document-list">${renderDocuments(job.documents)}</div>
          <button type="button" class="secondary-button add-document-button" data-add-document>＋ 新增文件</button>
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

function updateEventFields() {
  const form = $("#event-form");
  if (!form) return;
  const kind = form.elements.kind.value;
  const dates = $("#event-dates");
  dates.innerHTML = kind === "interview"
    ? `<label>面試日期<input name="event_date" type="date" required></label><label>面試時間<input name="interview_time" type="time"></label>`
    : `<label>測驗發出日期<input name="sent_on" type="date"></label><label>測驗截止日期<input name="due_date" type="date"></label>`;
  $("#event-format").innerHTML = kind === "interview"
    ? `<label>面試形式／類型<select name="interview_format" required>
        <option value="">請選擇</option>
        <option value="實體面試">實體面試</option><option value="視像面試">視像面試</option><option value="電話面試">電話面試</option>
        <option value="APT Test">APT Test</option><option value="One Way Interview">One Way Interview</option>
        <option value="Coding Interview">Coding Interview</option><option value="Group Interview">Group Interview</option>
        <option value="other">其他</option>
      </select></label>
      <div id="other-interview-format" hidden><label>請輸入其他形式／類型<input name="interview_format_other" maxlength="120" placeholder="輸入面試形式或類型"></label></div>`
    : "";
  updateOtherInterviewFormat();
}

function updateOtherInterviewFormat() {
  const form = $("#event-form");
  if (!form) return;
  const otherField = $("#other-interview-format", form);
  if (!otherField) return;
  const showOther = form.elements.interview_format.value === "other";
  otherField.hidden = !showOther;
  form.elements.interview_format_other.required = showOther;
}

function openDocumentDialog() {
  const form = $("#document-form");
  form.reset();
  $("#selected-file").textContent = "尚未選擇檔案";
  $("#save-document").disabled = true;
  $("#document-error").hidden = true;
  $("#document-error").textContent = "";
  $("#document-dialog").showModal();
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
      return;
    }
    $("#selected-file").textContent = file?.name || "尚未選擇檔案";
    submit.disabled = !file;
    error.hidden = true;
    error.textContent = "";
  });
  $("#choose-file").addEventListener("click", () => $("#document-file").click());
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
    $("#save-document").disabled = true;
    try {
      await api(`/api/jobs/${jobId}/documents`, { method: "POST", body: data });
      $("#document-dialog").close();
      await refresh();
      await openJob(jobId);
      showNotice("文件已安全儲存在本機。");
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
  $("#stage-dialog").showModal();
}

async function saveStage(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());
  try {
    const path = state.editingStageId ? `/api/stages/${state.editingStageId}` : "/api/stages";
    const result = await api(path, {
      method: state.editingStageId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const nextId = result.stage.id;
    await loadStages(nextId);
    $("#stage-dialog").close();
    await refresh();
    showNotice(state.editingStageId ? "階段設定已更新。" : "新求職階段已建立。");
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function handleClick(event) {
  $$(".job-actions[open]").forEach((menu) => {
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
    state.jobFilter = metric.dataset.jobFilter;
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
    if (!window.confirm("確定要刪除這個本機文件嗎？")) return;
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
    if (!window.confirm(`確定刪除「${job.company} · ${job.title}」？此操作會一併刪除該職位的面試、測驗及文件，且無法復原。`)) return;
    try {
      await api(`/api/jobs/${job.id}`, { method: "DELETE" });
      await refresh();
      showNotice("職位及其相關文件已刪除。");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (event.target.closest("[data-job-actions]")) return;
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
    if (state.activeFieldDirty) {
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
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("[data-job-actions]")) return;
    const row = event.target.closest("[data-open-job][tabindex]");
    if (row && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openJob(Number(row.dataset.openJob)).catch((error) => showNotice(error.message, true));
    }
  });
  $$(".nav-link").forEach((button) => button.addEventListener("click", () => setPage(button.dataset.page)));
  $("#add-job").addEventListener("click", () => openJob().catch((error) => showNotice(error.message, true)));
  $("#new-stage").addEventListener("click", () => openStageDialog());
  $("#edit-stage").addEventListener("click", () => openStageDialog(currentStage()));
  $("#stage-form").addEventListener("submit", saveStage);
  bindDocumentDialog();
  $("#stage-select").addEventListener("change", async (event) => {
    if (!confirmLeavingJob()) {
      event.target.value = String(state.stageId);
      return;
    }
    state.stageId = Number(event.target.value);
    localStorage.setItem("job-hunt-stage", String(state.stageId));
    try {
      await refresh();
    } catch (error) {
      showNotice(error.message, true);
    }
  });
  try {
    await loadStages();
    await refresh();
    window.setInterval(() => {
      if (!document.hidden && !$("#job-dialog").open) {
        refresh().catch((error) => showNotice(error.message, true));
      }
    }, 60000);
  } catch (error) {
    showNotice(error.message, true);
  }
}

initialize();
