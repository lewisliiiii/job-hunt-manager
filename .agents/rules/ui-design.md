---
description: Notion-inspired UI design system and anti-AI-slop rules for the job-hunt-manager frontend (static/index.html, static/styles.css, static/app.js).
---

# UI Design Rules — Notion Style

本專案是單人、本機執行的求職追蹤工作台。使用者每天用它檢視申請進度、即將到來的面試、職位細節與個人履歷文件。介面應像安靜、俐落、可長期專注使用的筆記型工作空間（偏 Notion 風格），而非喧賓奪主的 SaaS 行銷儀表板。

## 1. 色彩系統（Color Tokens）

以暖炭灰與紙感中性色為主，**嚴禁預設紫羅蘭 SaaS 配色**（如 `#6548d8` 與大面積淡紫底色）。

```css
:root {
  /* Surfaces */
  --bg-canvas: #ffffff;          /* 主內容畫布 */
  --bg-sidebar: #f7f7f5;         /* 側邊欄與次要分區底色 */
  --bg-subtle: #f1f1ef;          /* 表頭、次要區塊、輸入底 */
  --bg-hover: rgba(55, 53, 47, 0.045);
  --bg-active: rgba(55, 53, 47, 0.08);

  /* Ink */
  --ink-primary: #37352f;        /* 標題與主要文字（暖炭灰） */
  --ink-secondary: #5f5e5b;      /* 內文次要說明 */
  --ink-muted: #787774;          /* metadata、空狀態、placeholder */

  /* Borders (hairline) */
  --border: rgba(55, 53, 47, 0.09);
  --border-strong: rgba(55, 53, 47, 0.16);

  /* Accent */
  --accent: #37352f;             /* 主按鈕預設使用沉穩深灰黑 */
  --accent-hover: #22211d;
  --link: #2383e2;               /* 連結與焦點強調（Notion 藍，克制使用） */
  --link-soft: rgba(35, 131, 226, 0.10);
  --danger: #eb5757;
  --danger-bg: rgba(235, 87, 87, 0.08);
}
```

### 狀態標籤（Status Pills）
使用低飽和、柔和底色搭配同色系深字；**不使用發光圓點、高對比霓虹色或額外裝飾**。

- `saved`（已儲存）：底 `#efefed` / 字 `#5f5e5b`
- `applied`（已申請）：底 `#e7f3f8` / 字 `#245c7a`
- `interviewing`（面試中）：底 `#fbf3db` / 字 `#8a6116`
- `offer`（已獲 Offer）：底 `#edf3ec` / 字 `#2c6a4a`
- `rejected` / `withdrawn`（拒絕 / 撤回）：底 `#fdebec` / 字 `#93353a`

## 2. 字體與排版（Typography）

- **本機優先字體堆疊**（維持離線可用、不依賴外部 CDN）：
  `font-family: "Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", "Microsoft JhengHei", sans-serif;`
- **清晰可讀的字級階梯**（避免過度縮小的 `8–10px` 文字）：
  - 頁面標題 `h1`：`26–28px`，`font-weight: 700`，`letter-spacing: -0.025em`
  - 區塊標題 `h2`：`16px`，`font-weight: 600`
  - 內文 / 表格儲存格 / 側欄導覽：`13.5–14px`，`line-height: 1.5`
  - 次要資訊 / 標籤 / 表單提示：`12px`（原則上不低於 `11.5px`）
- **數字對齊**：KPI 數字、日期區塊、表格計數統一加上 `font-variant-numeric: tabular-nums`。
- **閱讀寬度**：長文字區塊與設定表單限制合適寬度，避免過寬拉長閱讀距離。

## 3. 版面、邊框與陰影（Layout & Elevation）

- **雙色平層結構**：左側固定寬度側欄 `#f7f7f5` + 右側純白主畫布 `#ffffff`，以 `1px solid var(--border)` 分隔，呈現 Notion 的紙面層次。
- **以細線與色階取代陰影**：一般卡片、表格、面板**不使用 drop shadow**；僅對話框（`<dialog>`）與浮動下拉選單允許極淡的陰影（如 `0 8px 24px rgba(15, 15, 15, 0.08)`）。
- **克制的圓角系統**：
  - 按鈕 / 輸入框 / 側欄項目：`6px`
  - 面板 / 表格外框 / 卡片：`8px`
  - 對話框：`10px`
  - 狀態標籤：`4px`（Notion 風格的微圓角標籤，而非全圓膠囊）
- **靜態沉穩的互動**：hover 時只改變背景色階（`var(--bg-hover)`）或邊框微深，**不做卡片上浮（`translateY`）動畫**。

## 4. 圖示與品牌標記（Icons & Brand）

- **全面使用一致的 SVG 線條圖示**（如 `16px × 16px`、`stroke-width: 1.5`、`stroke: currentColor`、`fill: none`），內嵌於 HTML 或 JS template，不依賴外部網路請求。
- **禁止**使用文字符號或 emoji 充當介面圖示（如 `▦`、`▤`、`⚙`、`↗`、`＋`、`×`）。
- 側欄品牌標誌維持簡潔的單色幾何符號或乾淨字標（wordmark），不用彩色圓角方塊塞單一英文字母。

## 5. 動效與無障礙（Motion & Accessibility）

- 僅在使用者主動觸發（開啟對話框、切換頁面、展開行內編輯）時使用輕微且快速的過渡（`120–160ms`）。
- 必須支援 `@media (prefers-reduced-motion: reduce)` 關閉非必要動畫。
- 所有可互動元素（按鈕、導覽、表單、表格列）保留清楚的 `:focus-visible` 外框（使用 `var(--link)`）。
- 維持手機版與窄視窗的響應式排版。

## 6. 去除 AI 味：禁用清單（Don'ts）

1. **禁止** 紫色系主調（`#6548d8` 等）或大面積漸層背景。
2. **禁止** KPI 卡片內的純裝飾圓形（`::after` 泡泡）、多色小方塊 icon 底色。
3. **禁止** 每個標題上方都塞一行大寫寬字距 eyebrow label（僅在真正需要分類資訊時保留，並取消全大寫英文感與過度 letter-spacing）。
4. **禁止** 在連結或按鈕文字尾巴機械式加上 `→` 或 `↗`。
5. **禁止** 大量小於 `11.5px`、低對比度的灰色文字。
6. **禁止** 把每個畫面都切碎成一格格厚重圓角卡片加上同一個灰色陰影。

## 7. 技術與文案邊界

- 維持純原生 `static/index.html`、`static/styles.css`、`static/app.js`，不引入前端框架或建置流程。
- 不將使用者資料或網頁請求送至第三方服務（字體、圖示皆維持本機優先或內嵌 SVG）。
- 所有修改不得破壞既有功能、API 互動與求職階段隔離邏輯。
- 介面文案維持精簡、主動語氣（例如「新增職位」「儲存變更」），空狀態與錯誤訊息清楚指出原因與下一步行動。
