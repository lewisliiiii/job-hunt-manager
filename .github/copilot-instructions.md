# Copilot instructions

## 專案脈絡

- 本專案是單人、本機執行的求職追蹤工具；職位資料按求職階段管理。
- 目前可用招聘網址建立職位記錄，但沒有從招聘網頁自動擷取欄位的功能。
- 面試及測驗、文件、申請狀態、儀表板與跨階段公司申請歷史是現有功能；修改時須保留它們的階段範圍。

## 架構與邊界

- `app.py` 使用 Python 標準庫 HTTP server 提供靜態頁面及 JSON API；預設綁定 `127.0.0.1:8000`。
- `store.py` 負責 SQLite schema、資料存取、遷移、職位逾期及文件儲存。不要在前端或 HTTP handler 複製資料庫業務規則。
- `static/index.html`、`static/app.js`、`static/styles.css` 是原生前端；沒有前端框架或套件建置流程。
- SQLite 資料庫和上傳文件存於本機資料目錄；`JOB_HUNT_DATA_DIR` 可覆寫資料目錄。不要把使用者資料傳送到第三方服務。
- 職位清單及儀表板只查詢目前階段；公司歷史可跨階段讀取。

## 硬性限制（MUST/NEVER）

- MUST 保持服務預設只綁定 loopback，不得預設對區域網絡或互聯網開放。
- MUST 經由 `app.py` 的 API 寫入資料，並將持久化與驗證規則放在 `store.py`。
- MUST 保留 SQLite schema 遷移，確保既有本機資料庫可升級而不丟失使用者資料。
- MUST 保持階段隔離：切換階段後，職位清單與儀表板不可混入其他階段的職位。
- MUST 按階段設定的期限（預設 120 日）處理仍在進行中的職位；沒有申請日期者不自動逾期，Offer、拒絕及撤回等已結案狀態不得被逾期程序改寫。
- MUST 只接受 `http://` 或 `https://` 職位網址；`POST` 與 `PATCH` 職位 API 均須驗證網址。
- MUST 只在文件類型為「履歷」且該次啟用重新命名時套用履歷檔名格式；自訂文字可按使用者排列位置，檔名元素至少保留一項。
- MUST 對檔名元素、分隔符及空格替代設定維持跨平台檔名安全驗證；空格替代設定適用於姓名、公司、職位及自訂文字。
- NEVER 將職位、文件、SQLite 資料或個人姓名傳送至第三方服務。
- NEVER 把工作階段的逾期天數或職位資料套用到其他階段。

## 驗證指令

- 單元測試：`python -m unittest discover -s tests -v`
- Python 語法檢查：`python -m py_compile app.py store.py tests/test_store.py`
- 前端瀏覽器測試指令：[TODO：目前未確認有設定瀏覽器測試工具或指令]

## 參考路徑

- HTTP server、API、啟動設定：`app.py`
- SQLite、遷移、驗證及資料存取：`store.py`
- 前端頁面結構：`static/index.html`
- 前端互動及 API 呼叫：`static/app.js`
- 前端樣式：`static/styles.css`
- 後端單元測試：`tests/test_store.py`
- 使用方式、資料目錄及測試指令：`README.md`
