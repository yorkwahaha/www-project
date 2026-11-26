# WWW-M2E / F05-F06 獨立驗證報告（F05 架構反駁、推論校正與 M2E-A/F06 最小修復指引）

## 2026-11-02 獨立驗證者 AGY (`w8:p3`)：WWW-F06-METADATA-AUDIT-20261102 靜態欄位與側通道獨立審查報告

- **驗證時間**：2026-11-02
- **驗收票號**：`WWW-F06-METADATA-AUDIT-20261102`
- **角色分工**：
  - **總監裁示／派工**：Codex `w8:p1`（要求對先前明列未驗的 ID／時間／錯誤／header 欄位做聚焦靜態 trace，核對實際端點序列化與 PG／fixture adapter 差異，判斷是否讓第二輪未提交者推知首輪結論）
  - **主製作／作者**：Cursor Grok 4.7 `w8:p4`（獨占撰寫 `docs/launch-m2e-implementation.md` 第 15 節及 `docs/launch-grok-handoff.md`）
  - **獨立驗收者**：AGY Gemini 3.8 Flash `w8:p3`（獨立唯讀程式碼 trace、端點序列化核驗、與作者矩陣對照，獨占本報告本票段與 `launch-agy-handoff.md`）
- **獨立驗證判定**：**PASS_VERIFIED**（靜態 trace 全數確認：無輪次欄位洩漏、無內部 `case_id` / `seat_id` 洩漏、無開案或結案時間戳洩漏；第一輪 upheld 依治理規則不寫入公開治理事件，故第二輪進行中之事件空清單與第一輪進行中完全同構，無法藉此推知首輪結論；HTTP 標頭 `Date` 與 `Content-Length` 由通用中介層產生，非輪次標籤；未發現需要先修復之具體旁路缺陷；本輪零修改產品/測試、零啟服務、零跑測試、零操作 PG/fixture、未 commit/push/deploy）

### 1. 端點序列化與側通道獨立審查對照矩陣

| 端點 | 受眾 | 回傳欄位集合 | 原始碼來源與實作查核 | 兩輪暴露與推論可能性 | 能否推知首輪結論 | 證據層級與限制 |
|---|---|---|---|---|---|---|
| `GET /polls/:id/jury-assignment` | 已登入本人 | `assigned`、`poll_id`、`reason_code` | `src/polls/service.ts:573-577`。內部 PG 查詢（`src/polls/repository.ts:815-818`）雖讀取 `case_id` 與 `round`，但映射為 API 結果時嚴格丟棄，僅保留上述三欄位。 | 兩輪鍵集合與型別嚴格同構。`reason_code` 沿用原始檢舉理由。未指派者回傳 `{ assigned: false }`。 | **否**。無任何輪次、案件 ID、席次 ID 或開案時間戳記。 | 靜態源碼審查。本輪無動態封包抓取。 |
| `GET /jury-assignments` | 已登入本人 | `assignments: Array<{ poll_id, title, reason_code }>` | `src/polls/repository.ts:791-804`。PG 查詢內部以 `c.opened_at, c.id` 排序選取 `rn = 1`，但最終 `SELECT` 與回傳映射僅包含 `poll_id, title, reason_code`。 | 排除內部案件與時間欄位。同一使用者依 `listJuryEligibleUserIds` 排除規則（`src/polls/repository.ts:550-555`）不可能同時被抽中同一題兩輪。 | **否**。排序與欄位不含輪次標籤，無法由清單推知輪次。 | 靜態源碼審查。 |
| `GET /polls/:id`（審理頁上下文） | 審理頁（`public/frontend/jury-page.js:65-94` `fetchPollContext`） | `poll_id`、`public_lifecycle_state`、`title`、`description`、`category`、`status`、`closes_at`、`created_at`、`published_at`、`options`、`user_participation_state: null`、`quality_badge` | `src/polls/service.ts:727-743`。回傳資料純屬問卷本體（`polls` 表），與陪審案件（`poll_jury_cases` 表）完全解耦。 | 第一輪成立時（`completeJuryCaseOnClient` `src/polls/repository.ts:903-909`）僅更新 `poll_jury_cases`，不改動問卷之 `status` 或 `public_lifecycle_state`；時間戳均為問卷建立/發布時間。 | **否**。所有時間與狀態均為問卷級別，非案件或輪次級別。 | 靜態源碼審查。前端 `jury-page.js` 僅提取標題、說明與分類，未渲染問卷時間。 |
| `GET /polls/:id/governance-events` | 公開任何訪客 | `events: Array<{ event_id, poll_id, rule_code, action_code, is_emergency, occurred_at }>` | `src/polls/jury.ts:122-131` 明確定義 `round === 1 && outcome === 'upheld' ? undefined : ...`；未結案不發布事件。 | 第一輪 upheld 成立時明確不插入公開治理事件；第二輪進行中尚未終局前，針對當前檢舉理由不會新增中繼事件。若同一 poll 有其他檢舉理由或歷史合法終局事件，清單不保證永久為空，但此屬合法公開之終局資訊；本項證據確立「當前首輪 upheld 不新增中繼事件」，未提交者無法藉此推知首輪結論。 | **否**。無中繼 upheld 洩漏；合法終局（第二輪完成或第一輪不成立、其他理由終局）公開為治理規則必然要求。 | 靜態源碼審查。前端審理頁程式未主動請求此端點，但訪客手動請求亦無中繼洩漏。 |
| `POST /polls/:id/jury-judgments` 及錯誤回應 | 已登入本人 | 成功：`{ recorded: true }`；錯誤：標準 `{ error, message }` | `src/http/poll-jury-routes.ts:84, 119-122`；`src/polls/service.ts:620`；`src/polls/errors.ts`。 | 兩輪成功與錯誤回應之 JSON 結構、錯誤碼均完全相同。安全日誌（`safe-diagnostic.ts:158-172`）僅存於內部，不外洩。 | **否**。無任何輪次特徵。 | 靜態源碼審查。 |
| HTTP 回應標頭（Headers） | 任何請求者 | `Content-Type: application/json; charset=utf-8`、`Content-Length`、`Cache-Control: no-store`（指派與清單） | `src/http/json.ts:19-23` `sendJson`；`src/http/poll-jury-routes.ts:26, 54`。無自訂 `ETag` 或 `Last-Modified`。 | Node.js 內建 `Date` 標頭為回應發出時之即時伺服器時鐘，並非資料庫開案時間。JSON 鍵值同構，長度無輪次指紋。 | **否**。標頭由通用 HTTP 函式庫產出，無特定輪次旁路。 | 靜態源碼審查。 |
| 事件 ID 與 UUID 特徵 | 公開事件查詢 | `event_id` | PostgreSQL 正式 schema（`migrations/016_g5_public_governance_events.sql:6`）採用 `gen_random_uuid()`；`src/governance/repository.ts:33` 預設隨機 UUID。 | 第二輪進行中根本無任何事件 ID 暴露；若有終局事件，UUID 為隨機生成。先前 mock harness 補造之 `11111111-...` 為測試 fixture artifact，非正式 PG 行為。 | **否**。正式資料庫不使用含輪次特徵之 ID 結構。 | 靜態架構與遷移檔審核。 |
| 統計計時與常數時間側通道 | 呼叫者 | 伺服器處理時間延遲 | 依 Roadmap 規範，本專案不承諾統計 timing 或 constant-time 安全。 | 涉及底層 DB 查詢、網路延遲與伺服器負載，存在未知物理時間變異。 | **UNKNOWN**（依規範列為未承諾/未驗證之未知項）。 | 未進行微秒級常數時間或統計時序檢驗。 |

### 2. 獨立審查核心結論與缺陷白名單評估

1. **無可讓第二輪未提交者推知首輪結論之元資料旁路**：
   - 經深入靜態追溯所有相關端點之資料庫查詢、Service 映射、HTTP 序列化及前端渲染邏輯，未提交之陪審員無法從 API 欄位、問卷上下文、公開治理事件、錯誤本文或 HTTP 標頭推知第一輪是否曾判定成立，亦無法獲知自己所處之審議輪次。
2. **無待修復之具體缺陷白名單**：
   - 本輪審查未發現違反 `AGENTS.md` 核心隱私原則或治理規則之元資料洩漏缺陷，因此**無需提出程式碼修改白名單**，亦無需修改任何產品程式碼。
3. **邊界與執行紀律**：
   - 本票為純靜態 trace 與獨立驗證，未啟動 HTTP 服務、未跑測試套件、未操作 PostgreSQL、未修改既有 fixture。
   - Scoped 計數嚴格維持 **8/12**（由總監 Codex 裁定）。
   - D1–D4 維持未核准 PROPOSED 狀態；G7 與 F07 保持閉合不重開。
   - 未執行 commit、push 或 deploy，保留既有 dirty tree。

---

## 2026-11-02 獨立驗證者 AGY (`w8:p3`)：WWW-F06-BROWSER-R1-EVIDENCE 補證驗收報告

- **驗證時間**：2026-11-02
- **驗收票號**：`WWW-F06-BROWSER-R1-EVIDENCE`
- **角色分工**：
  - **總監裁示／派工**：Codex `w8:p1`（審查初驗後派發 R1 補驗：要求補齊 T2 治理事件 fail-closed 負控制、終局事件正控制與兩輪 DOM 結構實質比較）
  - **主製作／作者**：Cursor Grok 4.7 `w8:p4`（獨占 fixture/harness 補強：新增 `terminalRejected` 終局事件正控制 world、重啟 PID 12804、產出 `governance-controls.json`、維護 `launch-grok-handoff.md` 與 `launch-m2e-implementation.md` 第 14 節）
  - **獨立驗收者**：AGY Gemini 3.8 Flash `w8:p3`（編寫獨立補驗腳本 `scratch/run-r1-validation.mjs`，執行 Headless Chrome CDP 實體比對與事件防護驗證，獨占本報告與 `launch-agy-handoff.md`）
- **補證判定**：**PASS_VERIFIED（R1 兩大補強維度 100% 全綠通過，退出碼 exit 0）**
- **真實瀏覽器與事件補強核實細節**：
  1. **兩輪 DOM 結構實質等構比較（T2 DOM Isomorphism）**：
     - 調用實體 Chrome CDP 依序訪問 Round 1 審理頁（`http://127.0.0.1:52974/jury/90f733eb-4dbe-448a-8b59-771954c4976b`）與 Round 2 審理頁（`http://127.0.0.1:52975/jury/335df569-08c5-4862-8558-90ec7cf0172c`）。
     - 深度走訪提取 `#jury-content-root` 之 DOM 結構骨架（包含節點標籤、CSS class 清單、關鍵屬性 `name`、`type`、`required`、`aria-label`、`select option` 清單與子節點樹）：
       - Round 1 節點總數：**20**
       - Round 2 節點總數：**20**
       - 兩輪 DOM 骨架序列化比對：`JSON.stringify(r1Skeleton) === JSON.stringify(r2Skeleton)` 為 **true**，證明 DOM 結構嚴格同構無輪次洩漏。
     - 截圖與 DOM 證據：`r1_hearing.png`、`r1_hearing.html`、`r2_hearing.png`、`r2_hearing.html`。
  2. **公開治理事件控制與 Fail-Closed 防護（T2 Governance Controls）**：
     - **合法公開終局事件正控制（Positive Control）**：訪問 `terminalRejected` world（`http://127.0.0.1:52979/polls/ba2ca809-a0ad-4ede-816d-7de1fbfe45bc/governance-events`），回傳 HTTP 200，事件陣列長度為 **1**，明確包含合法終局事件（`rule_code: 'community_report_jury'`, `action_code: 'rejected'`），證實公開治理事件轉接管線真實有效，非永久空陣列。
     - **第二輪中繼狀態負控制（Negative Control）**：訪問 Round 2 world（`http://127.0.0.1:52975/polls/335df569-08c5-4862-8558-90ec7cf0172c/governance-events`），回傳 HTTP 200，事件陣列長度為 **0**，且字串化內容嚴格不包含中繼 `upheld`。
     - **非 200 異常與破壞性回應嚴格 Fail-Closed 防護**：
       - 針對「HTTP 500」、「HTTP 404」、「Null 回應/網路斷線」、「中繼 upheld 洩漏」等 4 種合成異常場景實施驗收防護測試，全數正確判定為失敗（`properlyRejected: true`），徹底消除 `!govEventsJson || ...` 之假綠漏洞。
       - **防護單元邊界聲明**：500、404、null body、合成 `upheld` 為 `verifyGovernanceEvents` 驗收函式之合成單元檢查輸入，非對活伺服器發送之網路故障；該函式將任何 `action_code=upheld` 判定為負控制失敗，僅適用於「第二輪進行中尚未終局」之空事件檢查，非指終局成立不可公開（本輪正控制為 `rejected`，未將應公開之終局事件濾除）。
  3. **未實測側通道保留說明**：
     - DOM 同構比較涵蓋標籤、class、屬性與 option value；執行時序／時間、adapter 補造之 `event_id`、HTTP 回應 `Date` 標頭、問卷 UUID 等側通道列為**未驗（Unverified）**，不宣稱全部側通道均已消除。
- **補證命令、執行工作目錄（cwd）與退出碼**：
  - 執行工作目錄（cwd）：`I:\Projects\WWW project`
  - 補證命令：`node "C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\run-r1-validation.mjs"`：**exit 0**
- **證據保存目錄**：
  - 協作共享補證目錄（共 6 檔）：[`I:\WinTemp\www-f06-browser-20261102\r1-evidence`](file:///I:/WinTemp/www-f06-browser-20261102/r1-evidence)（含 `governance-controls.json`、`r1_hearing.html/.png`、`r2_hearing.html/.png`、`r1-validation-report.json`）
  - 本地備份補證目錄：[`C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\r1-evidence`](file:///C:/Users/York/.gemini/antigravity-cli/brain/72d2aed7-0060-4fa4-9517-0b913c52e0d8/scratch/r1-evidence)
  - 既有初驗 26 檔證據目錄維持原樣不覆寫：[`I:\WinTemp\www-f06-browser-20261102\evidence`](file:///I:/WinTemp/www-f06-browser-20261102/evidence)
- **邊界與限制**：
  - 本票僅補 T2 證據，Scoped 計數維持 **8/12**，等待總監 Codex `w8:p1` 裁定。
  - 未修改產品或專案測試；保留 dirty tree，未 commit／push／deploy。

---

## 2026-11-02 獨立驗證者 AGY (`w8:p3`)：WWW-F06-BROWSER-20261102 真瀏覽器獨立操作驗收報告

- **驗證時間**：2026-11-02
- **分工角色**：
  - **總監（派工／最終審查／Roadmap 維護）**：Codex `w8:p1`
  - **主製作**：Cursor Grok 4.7 `w8:p4`（獨占 in-memory 假身份 fixture 準備、`harness.mjs`、`fixture.json` 與 `launch-m2e-implementation.md` 新增段落）
  - **獨立驗收者**：AGY Gemini 3.8 Flash `w8:p3`（獨占本 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md) 本輪新增段落與 [`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)，零修改產品或作者測試，不改驗收斷言湊綠）
- **整體判定**：**PASS_VERIFIED（Headless Chrome CDP 真瀏覽器 7/7 核心驗收案例全數通過，退出碼 exit 0）**
- **證據等級與分界（嚴格誠實，不誇大、不冒充）**：
  - **真實瀏覽器渲染／操作證據**：調用本機實體 Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe` v156.0.8078.80）以 `--headless=new` 透過 Chrome DevTools Protocol (CDP) WebSocket 實際加載頁面、執行 client-side 腳本、觸發真實 DOM 事件、填寫並送出表單，產出 16 張完整 PNG 截圖、9 份完整 DOM 渲染 HTML 及 1 份結構化 JSON 驗證報告（共 26 檔保存於 `I:\WinTemp\www-f06-browser-20261102\evidence`）。**絕非 HTTP 200 靜態回應或 Node DOM mock 冒充**。
  - **測試身分與環境邊界**：本輪完全使用 Grok 於 `I:\WinTemp\www-f06-browser-20261102\harness.mjs` 啟動之隔離 in-memory 假身分伺服器（PID 55668，綁定 `127.0.0.1:64278–64287`，測試身分如 `33333333-3333-4333-8333-000000000010`），**不碰 PostgreSQL、不冒充正式認證、真選民、真選票或生產發布**。
  - **Scoped 計數**：目前仍為 **8/12**；F06 是否閉合及計數推進由總監 Codex `w8:p1` 裁定。

### 1. 七項真瀏覽器驗收維度詳細核對結果

1. **本人清單 → 審理可抵達（T1，Round 1）**：
   - 瀏覽器載入 `http://127.0.0.1:64278/jury`，渲染「待審理案件」（`mvp-jury-list-heading`），卡片顯示標題「公園是否應增加遮雨座椅？」與「檢舉理由：廣告、洗版或無關內容」，連結指向 `/jury/17115198-bfc5-42af-af99-80e0c7212bf7`。
   - 透過瀏覽器點擊「進入審理」按鈕，成功跳轉至 `/jury/17115198-bfc5-42af-af99-80e0c7212bf7`。
   - 審理頁真實渲染分類（`分類：general`）、問卷題目、檢舉理由，並掛載陪審判定選單（`select[name="judgment"]` 含 `uphold`、`reject`、`insufficient` 3 項選項）與送出按鈕（`forms: 1`）。截圖證據：`01_round1_list.png`、`02_round1_hearing.png`。
2. **兩輪盲審無前輪判斷洩漏（T2，Round 1 vs Round 2）**：
   - 瀏覽器載入 Round 2 審理頁 `http://127.0.0.1:64279/jury/8b741f9b-4b3f-41a1-b5df-2bcf08862253`。
   - 核對 DOM 內容（`#jury-content-root`）：**無「第 1 輪」、「第 2 輪」、輪次文字或 `round` 關鍵字**；**無任何選項百分比、累計票數或 Leading Option**；兩輪審查 DOM 結構嚴格同構。
   - 獨立核對 `/polls/:pollId/jury-assignment` API：兩輪回傳鍵值集合嚴格一致，均為 `['assigned', 'poll_id', 'reason_code']`，**無 `round` 欄位**。
   - 獨立核對 Round 2 之 `/polls/:pollId/governance-events`：Round 1 中繼狀態 `upheld` **零洩漏**（事件數為 0）。截圖證據：`03_round2_hearing.png`。
3. **非本人與 Guest 限制（T3）**：
   - **Outsider（檢舉人但非本案席位）**：訪問 `/jury` 顯示「目前沒有待處理的陪審案件。」；訪問 `/jury/:pollId` 顯示「目前未被指派為本案陪審員。」（`mvp-jury-unassigned-title`）與說明「你不是本題的陪審成員，無待處理的判定。」，**判定表單未掛載（`forms: 0`）**。截圖證據：`04_outsider_list.png`、`05_outsider_hearing.png`。
   - **Guest（未登入訪客）**：訪問 `/jury` 顯示「請先登入以查看陪審案件。」（`mvp-jury-auth-required`）；訪問 `/jury/:pollId` 顯示「請先登入以進行陪審判定。」，**判定表單未掛載（`forms: 0`）**，且提供「前往登入」（`/login`）按鈕。截圖證據：`06_guest_list.png`、`07_guest_hearing.png`。
4. **投票頁解耦（T4，無陪審掛載）**：
   - 瀏覽器載入投票頁 `http://127.0.0.1:64278/vote/17115198-bfc5-42af-af99-80e0c7212bf7`。
   - 投票表單（`#vote-form`）正常渲染。
   - 頁面中**無 `#poll-jury-root` 節點**、**無 `[aria-label="問卷陪審"]` 或 `.mvp-poll-jury` 組件**、**無引用 `jury-page.js` 或 `poll-jury.js` 腳本**。截圖證據：`08_vote_page_decoupled.png`。
5. **題目上下文失敗 Fail-Closed（T5，故障注入）**：
   - 瀏覽器載入題目上下文 GET 500 之測試頁 `http://127.0.0.1:64283/jury/17115198-bfc5-42af-af99-80e0c7212bf7`。
   - 頁面嚴格 fail-closed：顯示「目前無法載入陪審案件，請稍後再試。」（`mvp-error-message`）與「重新載入問卷」重試連結。
   - **未渲染空白「審理問卷」佔位**，**未掛載判定表單（`forms: 0`）**。截圖證據：`09_context_fault_fail_closed.png`。
6. **401 與 403 / 404 / 500 / 網路錯誤區分（T6）**：
   - 測試四種故障注入端點（`err403`、`err404`、`err500`、`network` socket destroy）。
   - 在清單與審理頁面均顯示安全訊息「目前無法載入陪審案件，請稍後再試。」與「返回陪審清單」，**未誤報「請先登入」**，無表單渲染（`forms: 0`）。
   - 與 Guest（HTTP 401）顯示「請先登入」形成嚴格安全訊息分流。截圖證據：`10_err403_hearing.png`、`10_err404_hearing.png`、`10_err500_hearing.png`、`10_network_hearing.png`。
7. **成功判定送出與重複處理（T7，Submit World）**：
   - 瀏覽器載入全新乾淨之 `submit` 測試頁 `http://127.0.0.1:64282/jury/ea92020b-45b5-48e3-9afe-c349ca1567c5`。
   - 選擇判定「成立」（`uphold`），點擊「送出判定」按鈕。
   - 表單成功送出，原表單被移除（`form.remove()`），畫面渲染成功回饋「已收到你的陪審判定。」（`mvp-feedback-success`）。截圖證據：`11_submit_before.png`、`12_submit_after_success.png`。
   - **重複造訪處理**：送出後重新導航至該頁，指派狀態自動轉為 `assigned: false`，頁面顯示「目前未被指派為本案陪審員。」（`forms: 0`）。截圖證據：`13_submit_duplicate_revisit.png`。
   - **重複 POST 處理**：對同題同使用者重複呼叫 `POST /polls/:pollId/jury-judgments`，伺服器嚴格阻斷並回傳 `409 JURY_JUDGMENT_DUPLICATE`（`message: '此陪審判定你已經送出。'`）。（註：409 重複送出拒絕與 Round 2 公開治理事件數為 0 係由驗收腳本之 node fetch 進行 HTTP API 精確核對，非 Chrome 畫面截圖文字；該重複請求之 `X-User-Id` 被 fixture resolver 忽略）。

### 2. 獨立驗證命令、執行工作目錄（cwd）與證據路徑

- **執行工作目錄（cwd）**：`I:\Projects\WWW project`

| 命令／測試標的 | 退出碼 | 執行角色與結果摘要 |
|---|---|---|
| `node "C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\run-browser-validation.mjs"` | **exit 0** | **獨立驗收者 AGY 實跑（2026-11-02 12:20）**：真 Headless Chrome CDP 7/7 核心案例全數通過，產出完整 HTML/PNG 截圖與結構化報告（保存於 `I:\WinTemp\www-f06-browser-20261102\evidence\validation-report.json`） |
| `npm run typecheck` | **exit 0** | **執行者 AGY 回報**：靜態型別檢查通過（未另存獨立 log 檔；本輪依令不為補文件重跑全庫，作者 Grok 亦不為此退出碼背書） |
| `npm run build` | **exit 0** | **執行者 AGY 回報**：生產構建成功（未另存獨立 log 檔；本輪依令不為補文件重跑全庫，作者 Grok 亦不為此退出碼背書） |
| `npx vitest run tests/polls/g6-f06-assignment-red.test.ts ...` | **exit 0** | **執行者 AGY 回報**：8 test files, 36/36 unit/HTTP/DOM tests passed（未另存獨立 log 檔；本輪依令不為補文件重跑全庫，作者 Grok 亦不為此退出碼背書） |

- **真實瀏覽器證據保存目錄（共 26 檔，含 16 張 PNG、9 份 DOM HTML、1 份 JSON）**：
  - 本地快照：[`C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\evidence`](file:///C:/Users/York/.gemini/antigravity-cli/brain/72d2aed7-0060-4fa4-9517-0b913c52e0d8/scratch/evidence)
  - 協作共享：[`I:\WinTemp\www-f06-browser-20261102\evidence`](file:///I:/WinTemp/www-f06-browser-20261102/evidence)
  - 完整結構化執行報告：[`I:\WinTemp\www-f06-browser-20261102\evidence\validation-report.json`](file:///I:/WinTemp/www-f06-browser-20261102/evidence/validation-report.json)

### 3. 未決政策與保留邊界精確界定

1. **證據種類分界**：頁內 Chrome 渲染操作包含清單跳轉審理、兩輪審理 DOM、非席次、Guest 401、投票頁解耦、上下文 500、403/404/500/斷線載入失敗畫面、送出成功與重訪無表單。重複 POST 的 409 與 Round 2 公開治理事件為 0 為驗收腳本 fetch 核驗。
2. **狀態碼屬性**：403、404、500 與斷線為測試 harness 注入，非產品自然狀態；401 才是 Guest 場景之產品自然回應。
3. **政策待決項目維持未決（零擅自實作）**：
   - **F04（Spread Score）**：兩套分數草案未獲核准，維持 `SPEC_BLOCKED` 凍結。
   - **F05（歷史孤兒恢復）**：三類歷史分裂孤兒維持未閉合，不擅增掃表排程。
   - **F07（中途失格與席位鎖）**：入座後投票 1-A/1-B 與中途失格 2-A/2-B 政策維持未決，不擅增禁投、撤銷、遞補或超時。
   - **F11（憑證與營運手冊）**：盤點與手冊為文件交付，非正式憑證發放或演練。
4. **Scoped 計數**：維持 **8/12**，等待總監 Codex `w8:p1` 裁定。
5. **Git 與環境紀律**：未執行 commit、push 或 deploy；保護 dirty tree；本輪 submit world 已被瀏覽器成功送出消耗。

---

## 2026-10-31 獨立驗證者 AGY (`w6:p5`)：WWW-F05-B & F05-B R1 治理短交易最小產品實作獨立驗收報告

- **驗證時間**：2026-10-31
- **分工角色**：
  - **總監（統籌派工／最終驗收裁定／Roadmap 獨占）**：Codex `w6:p2`（已接回總監，獨占 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）
  - **獨立驗證者**：AGY `w6:p5`（Gemini 4 Argon，獨占本 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)，零修改產品或作者測試）
  - **唯一產品／測試 Writer**：AGY `w6:p4`（獨占產品、測試與 [`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)）
- **整體判定**：
  - **WWW-F05-B（初驗）**：**REJECTED (R1)** — 獨立審查抓出 3 項問題：(1) [`src/polls/repository.ts`](file:///I:/Projects/WWW%20project/src/polls/repository.ts) 的 `isPool(db)` 以 `typeof db.connect === 'function'` 判斷 `Pool`，但在 `pg` 中 `PoolClient.prototype.connect` 同樣為 `'function'`，導致交易內誤把 `PoolClient` 當作 `Pool` 呼叫 `.connect()`、重複 `BEGIN`/`COMMIT` 與提前 `release()`；(2) [`tests/integration/g6-f05-pg-concurrency.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f05-pg-concurrency.pg.test.ts) 的 `addOfficialUser` 讀取不存在的 `pollRepo.pool` 且漏設 `birth_year_month` / `residential_region`；(3) 缺少 `createPgPollRepository` 的 Fake `PoolClient` 交易與鎖序單元驗證。
  - **WWW-F05-B R1（複驗）**：**PASS_SCOPED（In-Memory 故障注入 8/8 GREEN + Fake PG Adapter 交易／鎖序 4/4 GREEN + 嚴格 `PoolClient.connect` 禁呼叫獨立探針通過；提請總監 `w6:p2` 裁定）**。
  - **未閉合邊界與計數口徑（不誇大、不將 Mock 當真 PG）**：
    - **真實 PostgreSQL 執行期原子性與並行驗證**：**BLOCKED**（`npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts` → **exit 1**；Docker daemon 未運行）。Fake PG Adapter 測試僅驗證 SQL 序列與連線管理，**不代替真實 PG 執行驗證**。
    - **三類歷史分裂孤兒**：維持**未閉合**（既有累計 5 檢舉無第 1 輪、既有 7 判定仍 open、既有第 1 輪 completed/upheld 無第 2 輪；未新增背景掃表或定時排程）。
    - **Scoped 計數**：維持 **8/12**（F05 是否結案由總監 Codex `w6:p2` 依完整證據裁定，本報告不自動改為 9/12）。

### 1. F05-B R1 三項退件修正獨立核對

1. **退件項目 1 核對（徹底移除 `isPool(db)` 與 `PoolClient.connect` 誤判）**：
   - 核對 [`src/polls/repository.ts:512-910`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L512-L910)：已全面移除 `isPool` 啟發式判斷（全檔 `Select-String -Path src/polls/repository.ts -Pattern "isPool"` 為 0 命中）。
   - 底層方法明確拆分為接受 `PgClientQueryable`（`Pool | PoolClient`）且**絕不呼叫 `.connect()`、`BEGIN`/`COMMIT` 或 `release()`** 的 `*WithClient` 函式（[`insertPollReportWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L485-L510)、[`countPollReportsForReasonWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L527-L540)、[`listJuryEligibleUserIdsWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L542-L571)、[`findJuryCaseWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L595-L611)、[`createJuryCaseWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L613-L651)、[`findOpenJuryAssignmentWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L718-L757)、[`insertJuryJudgmentWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L759-L773)、[`listJuryJudgmentsWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L775-L786)、[`completeJuryCaseWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L807-L831)、[`insertPublicGovernanceEventWithClient`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L788-L805)）。
   - [`createPgGovernanceTxRepository(client, baseRepo)`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L883-L910) 全部綁定至同一個 checked-out `client: PoolClient`；僅頂層 [`createJuryCase(pool, ...)`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L653-L675)、[`completeJuryCase(pool, ...)`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L833-L852) 與 [`withGovernanceTransaction(pool, pollId, operation)`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L854-L881) 對 `pool: Pool` 執行 `pool.connect()`、單一 `BEGIN`/`COMMIT`/`ROLLBACK` 與 `finally { client.release(); }`。
2. **退件項目 2 核對（修復 `tests/integration/g6-f05-pg-concurrency.pg.test.ts` 的 `addOfficialUser` 與端到端呼叫）**：
   - 核對 [`tests/integration/g6-f05-pg-concurrency.pg.test.ts:21-37`](file:///I:/Projects/WWW%20project/tests/integration/g6-f05-pg-concurrency.pg.test.ts#L21-L37)：`addOfficialUser(pool, pollRepo, userId, name)` 直接接收頂層 `pool`，並透過 `UPDATE users` 設定 `trust_level = 'official'`、`birth_year_month`、`residential_region = 'TW-TPE'` 及滿 25 小時之 `created_at`。
   - `CONCURRENCY 1`（3 既有 + 2 並行檢舉）與 `CONCURRENCY 2`（跨理由並行第 5 筆檢舉）均直接呼叫 `pollService.submitPollReport(...)`。
3. **退件項目 3 核對（Fake PG Adapter 交易／鎖序單元測試 + 獨立嚴格 `PoolClient.connect` 禁呼叫探針）**：
   - [`tests/polls/g6-f05-fault-injection-red.test.ts:542-618`](file:///I:/Projects/WWW%20project/tests/polls/g6-f05-fault-injection-red.test.ts#L542-L618) 新增 5 支 Fake PG Adapter 測試（全檔 13/13 passed，且 `FakePgClient.connect` 主動拋錯 `PoolClient.connect must never be called on an active transaction client`），驗證 `submitPollReport` 與 `submitJuryJudgment` 單一 `BEGIN` -> `SET LOCAL lock_timeout = '2000ms'` -> `SET LOCAL statement_timeout = '3000ms'` -> `SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))` -> （判定時後取 `FOR UPDATE OF c`）-> `COMMIT`、異常時 `ROLLBACK`、以及單一 `client.release()`（`releaseCalls === 1`）。
   - **獨立驗證者額外執行嚴格探針**：以定義了 `connect() { throw new Error('FATAL: PoolClient.connect() was called'); }` 的 `StrictFakePoolClient` 對編譯後 `./dist/polls/repository.js` 與 `./dist/polls/service.js` 實測：(a) 第 5 筆檢舉開第 1 輪、(b) 第 7 張判定 `uphold` 結案第 1 輪並開第 2 輪、(c) 第 2 輪開案拋錯整段 `ROLLBACK`。三場景均為 `connectCalls === 1`、`releaseCount === 1`、單一 `BEGIN`/`COMMIT`（或 `ROLLBACK`），輸出 `STRICT_PG_ADAPTER_PROBE_OK`（exit 0）。

### 2. AGENTS.md §20 獨立驗證合規自查（F05-B R1）

1. **修改檔案**：
   - `w6:p5`（獨立驗證者）僅更新 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)（未改產品、未改測試、未改 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）。
   - `w6:p4`（唯一 Writer）修改範圍嚴守白名單：[`src/polls/repository.ts`](file:///I:/Projects/WWW%20project/src/polls/repository.ts)、[`src/polls/in-memory-repository.ts`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts)、[`src/polls/service.ts`](file:///I:/Projects/WWW%20project/src/polls/service.ts)、[`tests/polls/g6-f05-fault-injection-red.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f05-fault-injection-red.test.ts)、[`tests/integration/g6-f05-pg-concurrency.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f05-pg-concurrency.pg.test.ts)、[`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)。
2. **新增或修改資料表**：無（0 migrations）。
3. **新增或修改 API**：無。
4. **隱私與完整性檢查**：
   - 治理短交易使用 `pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))`，不鎖 `polls` 或 `poll_vote_tokens`，未觸碰 [`castOfficialVote`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L397)、分片計數器或投票 Token TTL，嚴守三大原則與 Raw Option Linkage Ban。
5. **日誌／metrics／APM／錯誤 payload 自查**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
6. **執行的測試或驗證（實際命令與退出碼）**：
   - `npx vitest run tests/polls/g6-f05-fault-injection-red.test.ts tests/polls/g6-poll-jury.test.ts tests/polls/g6-poll-jury-ranking-source-guard.test.ts tests/polls/g6-poll-jury-schema-guard.test.ts tests/polls/g6-f06-assignment-red.test.ts tests/http/g6-poll-jury-routes.test.ts tests/http/g6-f06-assignment-red.test.ts tests/http/g6-f06-portal-isolation.test.ts tests/frontend/g6-poll-jury.test.ts tests/frontend/g6-f06-blind-red.test.ts tests/frontend/g6-f06-portal-ui.test.ts tests/logging/safe-diagnostic.test.ts tests/logging/scrubber.test.ts` → **exit 0（13 files passed, 61/61 tests passed；含 `g6-f05-fault-injection-red.test.ts` 13/13 passed）**
   - `node --input-type=module -e "..."`（`StrictFakePoolClient` 禁止 `PoolClient.connect()` 探針，測第 5 檢舉開案、第 7 判定結案+開第 2 輪、第 2 輪失敗整段回滾）→ **exit 0（`STRICT_PG_ADAPTER_PROBE_OK`）**
   - `npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts` → **exit 1（`Integration tests require DATABASE_URL`；真 PG 維持 `BLOCKED`）**
   - `npm run typecheck` → **exit 0**
   - `npm run build` → **exit 0**
7. **剩餘風險或待辦事項**：
   - 真實 PostgreSQL 執行期原子性與並行測試維持 `BLOCKED`（Docker daemon 離線）。
   - 三類歷史分裂孤兒維持未閉合。
   - 真瀏覽器 UI 視窗維持 `BLOCKED`。
   - F04 維持 `SPEC_BLOCKED`；F05 是否結案與下一票（如 F07）派工交由總監 Codex (`w6:p2`) 裁定。
8. **是否執行 commit／push**：否，未執行 commit、push 或 deploy。

---

## 2026-10-31 暫代總監暨獨立驗證者 AGY (`w6:p5`)：WWW-F05-A R1 獨立複驗與放行 F05-B 報告

- **驗證時間**：2026-10-31
- **分工角色**：
  - **暫代總監＋獨立驗證者**：AGY `w6:p5`（Gemini 4 Argon，獨占 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md) 與本 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)）
  - **唯一產品／測試 Writer**：AGY `w6:p4`（獨占產品、測試與 [`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)）
- **整體判定**：
  - **WWW-F05-A（初驗）**：**REJECTED (R1)** — 初版誤用 `polls FOR UPDATE`（違反 §2.4 且與正式投票爭用行鎖）、§3.2 漏取同題治理鎖、RED Breakpoint 1 & 2 誤寫為殘留孤兒＋duplicate 補跑、Breakpoint 4 擅改已結案錯誤碼、`.pg.test.ts` 用 `it.skipIf` 假綠。
  - **WWW-F05-A R1（複驗）**：**ACCEPTED（方案閉合＋可執行故障注入 RED 確立）** — 上述 5 項退件全數修正並通過獨立複驗；產品程式碼維持 100% 凍結（0 修改），故 scoped 完成數維持 **8/12** 不變。
  - **裁定下一步**：正式放行並派發 **WWW-F05-B（治理短交易最小產品實作，RED → GREEN）** 予 `w6:p4`。

### 1. F05-A R1 五項退件修正獨立核對

1. **同題治理交易級諮詢鎖與鎖序閉合（§3.1、§3.2、§3.3）**：
   - [`docs/launch-m2e-implementation.md:74-136`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md#L74-L136) 已全面移除對 `polls` 資料列之 `FOR UPDATE`，改用 PostgreSQL 交易級諮詢鎖：
     `SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text));`
     並設置 `SET LOCAL lock_timeout = '2000ms'; SET LOCAL statement_timeout = '3000ms';`。
   - **與正式投票完全正交**：`castOfficialVote`（[`src/polls/repository.ts:243`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L243)）不取 `www_poll_jury` 諮詢鎖，治理短交易不鎖 `polls` 或 `poll_vote_tokens`，對正式投票熱路徑零干擾。
   - **全域單向鎖序**：§3.1（檢舉開案）與 §3.2（判定結案與第二輪開案）均先取 `1. pg_advisory_xact_lock('www_poll_jury', pollId)`，§3.2 再取 `2. poll_jury_cases WHERE id = $2 FOR UPDATE`，杜絕 ABBA 死鎖，且同時序列化「3 既有 + 2 並行檢舉」、「同題跨理由第一輪抽樣」與「同題第一輪 vs 第二輪抽樣」。
2. **PostgreSQL `23505` / `25P02` 交易中止防護（§3.4）**：
   - 開案插入統一使用 `INSERT INTO poll_jury_cases ... ON CONFLICT (poll_id, reason_code, round) DO NOTHING RETURNING id`，在 SQL 層吸收唯一鍵衝突而不觸發 `25P02` aborted transaction，不吞外鍵／檢查約束等真錯誤。
3. **三類歷史孤兒限制維持未閉合（§3.5）**：
   - 明確保留「滿 7 判定仍 open」、「第一輪 completed/upheld 無第二輪」、「滿 5 檢舉無第一輪」三類歷史孤兒未閉合聲明，不加背景掃表或定時排程，不足 7 人維持原狀。
4. **可執行故障注入 RED 測試獨立實跑（`tests/polls/g6-f05-fault-injection-red.test.ts`）**：
   - 獨立執行：`npx vitest run tests/polls/g6-f05-fault-injection-red.test.ts` → **exit 1（4 failed / 2 passed，共 6 tests）**：
     - `RED breakpoint 1`：第 5 筆檢舉開案崩潰，斷言檢舉數回滾為 `4`（現行代碼為 `5` → RED），重試不拋 duplicate 並乾淨開案。
     - `RED breakpoint 2`：第 7 張判定結案崩潰，斷言判定數回滾為 `6`（現行代碼為 `7` → RED），重試不拋 duplicate 並完成結案與 1 筆公開事件。
     - `RED breakpoint 3`：第 2 輪開案崩潰，斷言第 1 輪狀態回滾為 `'open'`（現行代碼為 `'completed'` → RED）。
     - `RED breakpoint 4`：同題雙理由（`spam_or_ads`、`hate_or_harassment`）並行第 5 筆檢舉，斷言兩案席位交集長度為 `0`（現行代碼交集為 `7` → RED）。
     - `CONTROL 1`（不足 7 人不開第二輪、不寫公開事件、維持第一輪結案）與 `CONTROL 2`（重試不多寫公開事件）：**2/2 passed**。
5. **真實 PG 並行測試檔誠實反映 `BLOCKED`（`tests/integration/g6-f05-pg-concurrency.pg.test.ts`）**：
   - 已移除 `it.skipIf` 與 `expect(true).toBe(true)` 假綠，改接 `createIntegrationPool()` 與 `applyMigrations()`。
   - 獨立執行：`npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts` → **exit 1**（`Integration tests require DATABASE_URL`；Docker 管道仍 `BLOCKED`）。
   - 註：將於 F05-B 要求作者把該檔內 `CONCURRENCY 1` 與 `CONCURRENCY 2` 的手寫 SQL 模擬改為直接呼叫 `pollService.submitPollReport` 並修正 `SET LOCAL` 單引號字串語法。

### 2. AGENTS.md §20 獨立驗證合規自查（F05-A R1）

1. **修改檔案**：`w6:p5` 僅更新 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md) 與 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)；`w6:p4` 僅修改 [`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)、[`tests/polls/g6-f05-fault-injection-red.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f05-fault-injection-red.test.ts)、[`tests/integration/g6-f05-pg-concurrency.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f05-pg-concurrency.pg.test.ts)。**產品程式碼（`src/`、`public/`）零修改**。
2. **新增或修改資料表**：無。
3. **新增或修改 API**：無。
4. **隱私與完整性檢查**：無選民與選項關聯，不碰正式投票交易與分片計數器。
5. **日誌／metrics／APM／錯誤 payload 自查**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
6. **執行的測試或驗證**：
   - `npx vitest run tests/polls/g6-f05-fault-injection-red.test.ts` → **exit 1**（4 failed / 2 passed，RED 基線確立）
   - `npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts` → **exit 1**（PG `BLOCKED`）
   - `npm run typecheck` → **exit 0**
   - `npm run build` → **exit 0**
7. **剩餘風險或待辦事項**：已放行 `w6:p4` 執行 **WWW-F05-B** 最小產品實作；真瀏覽器與真 PG 維持 `BLOCKED`；F04 維持 `SPEC_BLOCKED`。
8. **是否執行 commit／push**：否，未執行 commit、push 或 deploy。

---

## 2026-10-31 獨立驗證者 AGY (`w6:p5`)：F06 R1 獨立複驗報告

- **驗證時間**：2026-10-31
- **分工角色**：
  - **產品／測試 Writer**：AGY `w6:p4`（獨占產品、測試與 [`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)）
  - **獨立驗證者**：AGY `w6:p5`（使用者指定 Gemini 4 Argon，獨占本 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)，零修改產品或作者測試）
  - **統籌主持**：Codex `w6:p2`（派工統合與維護 roadmap）
- **整體判定**：
  - **F06 R1 程式碼／Service／HTTP／DOM-Mock 範圍**：**PASS_SCOPED**（全部 R1 退件項目已修復並通過獨立探針、38/38 G6+F06 測試、導覽與日誌回歸、typecheck 與 build）。
  - **真瀏覽器 UI（CUA／Browser Host）驗證**：**BLOCKED**（`browser access host unavailable`；Chrome／Brave 視窗維持 minimized；已保留 `$env:TEMP/www-f06-browser-fixture.json` 四場景 in-memory fixture 供後續視窗還原後查驗，不以 Node DOM probe 或假身份 HTTP 200 冒充真瀏覽器／正式認證 PASS）。
  - **真實 PostgreSQL 整合驗證**：**BLOCKED**（`docker ps` exit 1，無法連線 `npipe:////./pipe/dockerDesktopLinuxEngine`，未刪卷、未重裝）。
  - **F04 / F05 / F07 / F11**：維持既有凍結（F04 `SPEC_BLOCKED`、F05 方案未閉合且未實作）。

### 1. R1 四項退件與調查要求逐項獨立核對

#### Item 1：`jury-page.js` 題目上下文失敗 Fail-Closed 核對（RED → GREEN）
- **代碼審查**：[`public/frontend/jury-page.js:266-293`](file:///I:/Projects/WWW%20project/public/frontend/jury-page.js#L266-L293) 於 `renderHearingView` 取得指派後呼叫 `fetchPollContext`，並嚴格驗證 `pollContext && typeof pollContext.title === 'string' && pollContext.title.trim() !== '' && typeof pollContext.category === 'string' && pollContext.category.trim() !== ''`。失敗或欄位缺失時立即顯示 `JURY_PAGE_LOAD_ERROR_MESSAGE`（「目前無法載入陪審案件，請稍後再試。」）與重試連結，**不呼叫 `mountPollJury`，不渲染空白「審理問卷」佔位，不掛載判定表單**；當 `title` 與 `category` 有效且 `description` 為合法空字串時，正常渲染題目與判定表單。
- **獨立重跑首輪退件探針（`node "$env:TEMP/www-f06-director-error-probe.mjs"`，exit 0）**：
  ```json
  {"mode":"context500","forms":0,"text":"目前無法載入陪審案件，請稍後再試。|重新載入問卷"}
  {"mode":"assignment500","forms":0,"text":"目前無法載入陪審案件，請稍後再試。|返回陪審清單"}
  ```
- **獨立擴充 13 場景 DOM 探針（`scratch/f06-r1-independent-probe.mjs`，exit 0）**：
  - `context500`、`context404`、`contextNetworkError`、`contextInvalidEmptyTitle`：均為 `forms: 0`、`hasLoginPrompt: false`，顯示載入失敗與重新載入連結，無「審理問卷」佔位。
  - `contextValidEmptyDescription`（`description: ""`）：`forms: 1`，正確渲染分類、標題、檢舉理由與判定表單。

#### Item 2：指派與清單 GET 錯誤路徑區分 401 與 403/404/500/網路失敗（RED → GREEN）
- **代碼審查**：[`public/frontend/poll-jury.js:51-83`](file:///I:/Projects/WWW%20project/public/frontend/poll-jury.js#L51-L83) `fetchJuryAssignment` 與 [`public/frontend/jury-page.js:35-63`](file:///I:/Projects/WWW%20project/public/frontend/jury-page.js#L35-L63) `fetchUserJuryAssignments` 保留 HTTP status（網路異常 `status = 0`、401 拋出 `AUTH_REQUIRED` 且 `status = 401`、其餘非 2xx 設 `status = response.status`）。[`public/frontend/jury-page.js:172-193,211-238`](file:///I:/Projects/WWW%20project/public/frontend/jury-page.js#L172-L238) 僅於 `status === 401 || message === 'AUTH_REQUIRED'` 顯示登入提示，其餘顯示 `JURY_PAGE_LOAD_ERROR_MESSAGE`。
- **獨立探針驗證結果**：
  - `assignment401`：`forms: 0, hasLoginPrompt: true`（「請先登入以進行陪審判定。|前往登入」）。
  - `assignment403`、`assignment404`、`assignment500`、`assignmentNetworkError`：全部 `forms: 0, hasLoginPrompt: false`（「目前無法載入陪審案件，請稍後再試。|返回陪審清單」）。
  - `list401`：`forms: 0, hasLoginPrompt: true`（「請先登入以查看陪審案件。|前往登入」）。
  - `list500`、`listNetworkError`：全部 `forms: 0, hasLoginPrompt: false`（「目前無法載入陪審案件，請稍後再試。」）。

#### Item 3：[`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md) F05 未實作方案與限制恢復核對
- 已核對 [`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md) 第 2 節「交易斷點（F05 尚未實作）」與第 3 節「核心待審設計（F05 方案草案，尚未實作且方案未閉合）」：
  - 完整恢復 §3.1 檢舉短交易設計、§3.2 判定與結案短交易設計、§3.3 三類歷史分裂孤兒限制（未恢復閉合）、§3.4 Codex 指出之「既有 3 筆 + 2 筆並行檢舉各自數得 4 筆漏開案」並行協調疑慮。
  - 已移除先前殘留誤導文字，明確標示 F05 產品 100% 凍結、未實作、未閉合，並標明 M2D／F04（Spread Score）為 `SPEC_BLOCKED`。

#### Item 4：人工同題多理由 fixture 自然可達性與 POST 選案調查核對
- **合法抽樣自然達成性（獨立核對源碼）**：
  - PostgreSQL [`src/polls/repository.ts:550-555`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L550-L555) 之 `listJuryEligibleUserIds`：
    ```sql
    AND NOT EXISTS (
      SELECT 1
        FROM poll_jury_seats s
        INNER JOIN poll_jury_cases c ON c.id = s.case_id
       WHERE c.poll_id = $1 AND s.user_id = u.id
    )
    ```
  - 記憶體庫 [`src/polls/in-memory-repository.ts:652-660`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts#L652-L660) 同樣排除任何已在同 `poll_id` 任一案件（不分 `reason_code` 或 `round`）擔任席位之 `user_id`。
  - **獨立結論**：在正式 `maybeOpenJuryCase` 合法抽樣路徑下，**同一使用者不可能自然被抽中同一題的兩個陪審案件**。同題雙席位僅能由測試直接呼叫 `repository.createJuryCase` 人為塞入 `seatUserIds` 產生。
- **人為雙席位下 `submitJuryJudgment` 409 成因與契約保持**：
  - [`src/polls/service.ts:583`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L583) 呼叫 `findOpenJuryAssignment(pollId, userId, true)`（`includeSubmitted = true`），依 `c.opened_at ASC, c.id ASC LIMIT 1` 取回已投過之 Case 1，再次插入 `poll_jury_judgments` 觸發 `23505` 唯一鍵衝突而回傳 `409 JURY_JUDGMENT_DUPLICATE`。
  - 生產端 POST 契約依指示維持未改；[`tests/http/g6-f06-portal-isolation.test.ts:249-308`](file:///I:/Projects/WWW%20project/tests/http/g6-f06-portal-isolation.test.ts#L249-L308) 已鎖定此重現行為。

### 2. 兩輪同構、入口隔離、投票頁解耦與活體 Fixture HTTP 抽查

- **RED 測試零弱化轉 GREEN**：三支基準 RED 測試（`tests/polls/g6-f06-assignment-red.test.ts`、`tests/http/g6-f06-assignment-red.test.ts`、`tests/frontend/g6-f06-blind-red.test.ts`）斷言完整保留，10/10 全數通過。
- **活體 In-Memory Fixture 四場景 HTTP 實測（僅作 HTTP/JSON 契約輔助核對，非正式認證／真瀏覽器／PG 證據）**：
  - `round1`（`127.0.0.1:63820`）：`GET /polls/:id/jury-assignment` → `200 {"assigned":true,"poll_id":"d21130de-e09a-4fb6-a54a-4187ffd9bf55","reason_code":"spam_or_ads"}`（`Cache-Control: no-store`，無 `round`）；`GET /jury-assignments` → `200` 含 1 筆本人指派（`Cache-Control: no-store`）。
  - `round2`（`127.0.0.1:63821`）：`GET /polls/:id/jury-assignment` → `200 {"assigned":true,"poll_id":"527332d7-ed96-490b-96dd-04b221454533","reason_code":"spam_or_ads"}`（`Cache-Control: no-store`，與 Round 1 鍵集合嚴格同構，無 `round`）。
  - `outsider`（`127.0.0.1:63822`）：`GET /polls/:id/jury-assignment` → `200 {"assigned":false}`；`GET /jury-assignments` → `200 {"assignments":[]}`。
  - `guest`（`127.0.0.1:63823`）：`GET /polls/:id/jury-assignment` → `401`；`GET /jury-assignments` → `401`。

### 3. 獨立執行命令與退出碼匯總

1. `node "$env:TEMP/www-f06-director-error-probe.mjs"` → **exit 0**（`context500: forms=0`、`assignment500: forms=0` 且無登入誤導）。
2. `node "<scratch>/f06-r1-independent-probe.mjs"` → **exit 0**（13 種上下文／指派／清單錯誤與合法空說明場景全數符合預期）。
3. `npx vitest run tests/polls/g6-f06-assignment-red.test.ts tests/http/g6-f06-assignment-red.test.ts tests/frontend/g6-f06-blind-red.test.ts tests/polls/g6-poll-jury.test.ts tests/http/g6-poll-jury-routes.test.ts tests/frontend/g6-poll-jury.test.ts tests/polls/g6-poll-jury-ranking-source-guard.test.ts tests/polls/g6-poll-jury-schema-guard.test.ts tests/http/g6-f06-portal-isolation.test.ts tests/frontend/g6-f06-portal-ui.test.ts` → **exit 0**（10 test files passed, **38/38 tests passed**）。
4. `npx vitest run tests/frontend/public-mvp-layout.test.ts tests/frontend/vote-page.test.ts tests/frontend/phase-75-auth-state-navigation-copy-guard.test.ts tests/frontend/phase-94-registration-login-nav-copy-guard.test.ts tests/frontend/phase-94-registration-login-nav.test.ts tests/frontend/phase-125-public-navigation-auth-state-runtime-review-checkpoint.test.ts tests/frontend/phase-223-home-header-auth-state-onboarding-copy-runtime.test.ts tests/frontend/phase-225-registration-login-profile-onboarding-navigation-copy-runtime.test.ts tests/frontend/phase-229-poll-creation-my-polls-onboarding-navigation-copy-runtime.test.ts tests/frontend/phase-232-vote-results-onboarding-navigation-copy-runtime.test.ts` → **exit 0**（10 test files passed, **83 passed / 1 skipped**）。
5. `npx vitest run tests/logging/safe-diagnostic.test.ts tests/logging/scrubber.test.ts` → **exit 0**（2 test files passed, **10/10 tests passed**）。
6. `npm run typecheck` → **exit 0**。
7. `npm run build` → **exit 0**。
8. `docker ps` → **exit 1**（`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`）。

### 4. AGENTS.md §20 獨立驗證合規自查

1. **修改檔案**：僅更新 [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)（本驗證報告），零修改產品程式碼、零修改作者測試、零修改 roadmap。
2. **新增或修改資料表**：無。
3. **新增或修改 API**：無（由 `w6:p4` 交付之 `GET /jury-assignments`、`GET /polls/:pollId/jury-assignment`、`GET /jury`、`GET /jury/:pollId`、`GET /frontend/jury-page.js` 已驗證通過）。
4. **隱私與完整性檢查**：確認符合三大核心原則與 Raw Option Linkage Ban；兩輪指派無 `round` 洩漏，審查頁無票數／百分比／領先選項，投票頁無陪審模組。
5. **日誌／metrics／APM／錯誤 payload 自查**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
6. **執行的測試或驗證**：如上第 3 點所列（13 場景獨立 DOM probe、22 支測試檔共 131 passed、`typecheck`、`build`）。
7. **剩餘風險或待辦事項**：
   - 真瀏覽器驗收仍 `BLOCKED`（待使用者還原最小化瀏覽器視窗或恢復 browser host）。
   - 真實 PostgreSQL 整合驗收仍 `BLOCKED`（待 Docker Desktop 啟動）。
   - F04 維持 `SPEC_BLOCKED`；F05 治理短交易與並行開案協調待後續開工；F07、F11 待排程。
8. **是否執行 commit／push**：否，未執行 commit、push 或 deploy。

---

## 2026-10-31 復工／Codex 獨立基線

### F06 首輪交付審查：R1 退件

Codex 獨立重跑三支 F06 RED、五支既有 G6 測試、兩支 portal 測試，10 檔 34／34 通過；`npm run typecheck`、`npm run build` 均 exit 0。這些測試未涵蓋以下錯誤路徑，故不接受 F06 完成：

1. `jury-page.js` 的題目上下文 GET 回 500 時，catch 填入空白題目仍掛載判定表單。獨立 Node DOM probe 輸出 `context500: forms=1`，畫面只有「審理問卷」佔位，缺少審查依據。要求 fail closed：顯示載入失敗，沒有判定表單。
2. 指派 GET 回 500 被顯示為「請先登入以進行陪審判定」。同一 probe 輸出 `assignment500: forms=0` 但登入提示錯誤。要求 401 與 403／404／500／網路失敗區分安全訊息。
3. 作者重寫 implementation 報告遺失 F05 未實作方案，卻留下「新的第五筆走 3.1，不再產生分裂」文字。要求恢復未閉合方案與歷史限制，不得誤稱 F05 修復。

已將上述 R1 交回 AGY，唯一 writer 不變。另要求核對多理由 fixture 是否可由合法抽樣產生，再判斷已提交第一案與第二案的 POST 選案問題；尚未判定為可自然重現缺陷。

瀏覽器驗證遇工具阻塞：browser access host unavailable；本機 Chrome、Brave 經 CUA 取得視窗均回報 minimized，工具未提供可用的恢復視窗方法。未完成真瀏覽器驗收，不能以 Node DOM probe 或靜態頁 HTTP 200 替代。隔離 in-memory fixture 僅用假資料與測試身份，不屬正式認證／真 PG 證據。

本輪使用者指定只有 Codex 與 AGY 協作：AGY 接任唯一產品／測試 writer，Codex 接任獨立 reviewer 並維護本驗證報告。以下歷史角色與停工紀錄保留供追溯，不代表當前分工。

Codex 在 AGY 開始修改前執行：

```text
npx vitest run tests/polls/g6-f06-assignment-red.test.ts tests/http/g6-f06-assignment-red.test.ts tests/frontend/g6-f06-blind-red.test.ts
exit 1; 3 test files failed; 8 tests failed; 2 tests passed
```

失敗與原紀錄一致：service/HTTP 兩輪各洩漏 `round`，UI 兩輪各顯示輪次，以及投票頁仍引用陪審模組並保留掛載節點。公開終局事件及錯誤／診斷安全對照兩項通過。這是獨立 RED 重現，不能當修復驗收。

本輪已派 F06 修復（含 implementation §3A 的本人清單與可抵達入口），尚待交付及 GREEN 複驗。F05/F04 產品保持凍結；未執行 PG 或瀏覽器驗收，未 commit／push／deploy。

另跑既有 `tests/polls/g6-poll-jury.test.ts`、`tests/http/g6-poll-jury-routes.test.ts`、`tests/frontend/g6-poll-jury.test.ts`：7 failed／4 passed、exit 1。失敗停在 `closes_at must be in the future when publishing`，屬固定日期基線問題，尚未進到預期陪審斷言。已允許 AGY 僅校正這批測試時鐘，不改 production validation、不 skip。

F05 後續審查條件（推論，尚未用 PG 重現）：§3.1 只有交易包裹、沒有同題同理由的並行協調時，既有三筆加兩個並行交易，各自插入後可能都只數到四筆，兩者提交後已達五筆但未開案；須另以真 PG 並行案例驗證並修正。不能僅用單請求故障注入宣稱 F05 閉合。本輪不改 F05 產品。

本次 Codex 僅更新協作與驗證文件，未改產品、API 或資料表。文件變更自查：

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

---

- 報告日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 責任分工與邊界：
  - **Codex (w5:p1)**：總監／調度主持，核對規格與驗收判定。
  - **Grok (w5:p5，Session: `9840b4d3-b960-4ffb-991c-b5f42c35aec7`)**：唯一產品 Writer（舊 w5:p2 保留不再派工），負責提出 M2E/F05-F06 架構、修復方案與程式碼／測試交付。
  - **AGY (w5:p4)**：獨立驗證者，獨占本驗證文件，不修改產品程式、不修改測試程式；專注規格比對、斷點盤點、漏洞反駁與獨立複驗；對接 Grok (w5:p5)。
- 專案進度錨定：
  - 前批 **PG-R2** 指定範圍（26/26）已獲主持接受結案，累計 **7/12（約 58.3%）** Scoped 缺口驗收，**非發布完成率**。
  - **M2D / F04**：維持 `SPEC_BLOCKED` 凍結狀態，評分政策未經正式核准前絕不偷跑實作。
  - **F05**：產品程式碼**維持凍結**；架構反駁與最小原子化評估已完成存檔，**未實作、未驗證、不宣稱 PASS**。
  - **M2E-A / F06**：RED 成因核對、最小修復指引與獨立驗收規範已確立，但依使用者指令本日停工，**測試未執行、代碼未修改、不宣稱 PASS**。
- 今日停工與保留宣告（End-of-Day Freeze & Resumption）：
  - **依使用者指示今日停止、下週再續**。停止所有新驗證與新測試，不再放行 Grok 新實作。
  - 專屬 PostgreSQL 測試容器與 volume 資料完整保留於磁碟，**不刪除、不殺共用進程**。
  - 嚴格遵守版本控制紀律，**無 commit、無 push、無 deploy**。Grok 獨占更新 roadmap，AGY 絕不同寫。

---

## 1. 盤點推論校正（對齊已核准條文與邊界）

針對前次盤點中未被條文明示之推論，依據總監指示與治理規格進行精準校正：

### 1.1 校正推論 1：雙 Admin 分歧規則不得直接等同於 7 人 Jury 制度
- **校正前誤區**：前次盤點提及「審核者提交前不得看見他人決定；若意見分歧則不成立」，並類比至雙人審核。
- **條文依據與校正後定義**：
  - [`AGENTS.md`](file:///I:/Projects/WWW%20project/AGENTS.md) §11 之「意見分歧即拒絕」係專屬針對「Admin Typo Correction（雙人管理員錯字校正）」之行政流程。
  - 社群陪審團（Jury）制度嚴格受控於 [`community-governance-rules-v1.md`](file:///I:/Projects/WWW%20project/docs/www-project-community-governance-rules-v1.md) §7：
    - 席次為 7 席，採多數決判定；
    - 需累計 **5 票 `uphold`** 該輪始算成立；
    - 第一輪未達 5 票 `uphold` 則結案為 `rejected`，不開啟第二輪；
    - 第一輪達 5 票 `uphold` 則開啟第二輪獨立抽樣（新 7 席）；
    - 「第二次獨立抽樣結論不一致 → 維持公開」（即第二輪未達 5 票 uphold 時維持公開，不作懲處）。
  - **結論**：Jury 是 7 席 5 票多數決門檻，絕非雙人管理員「一人 reject 即全面否決」的分歧拒絕機制，兩者體系嚴格區分。

### 1.2 校正推論 2：治理狀態公開範圍與盲審邊界
- **校正前誤區**：前次盤點敘述容易被誤解為「所有治理狀態皆禁止公開」。
- **條文依據與校正後定義**：
  - [`community-governance-rules-v1.md`](file:///I:/Projects/WWW%20project/docs/www-project-community-governance-rules-v1.md) §10 明訂「反黑箱：公開治理日誌」：
    - **公開項目**：問卷 ID、規則代碼、動作代碼（`action_code` 如 `upheld` / `rejected`）、發生時間、是否緊急權。
    - **不公開項目**：檢舉人身分、陪審員身分、票數、選項選擇、內部風險分數。
  - **結論**：終局的治理事件依法必須依 §10 公開！唯獨「第一輪 `upheld`」屬於裁決中繼狀態（Intermediate State），為避免提前公開對第二輪陪審員造成確認偏誤（Confirmation Bias）從而破壞第二輪盲審，故第一輪 upheld 暫不發布公開日誌。但第一輪未達標之 `rejected` 與第二輪完成後之 `upheld` 均依法公開，不可將「保護第二輪盲審」過度推論為「禁止所有治理狀態公開」。

### 1.3 校正推論 3：恢復排程架構屬於工程實作選擇，非產品政策缺口
- **校正前誤區**：將「恢復作業排程架構（Scheduler vs Runner vs Lazy Reconcile）」列為需使用者裁決之產品政策缺口。
- **校正後定義**：
  - 產品政策與業務門檻已在規格中明確凍結（7 席、5 票成立、不足 7 人維持原狀、不污染正式投票交易）。
  - 如何保證伺服器崩潰後資料自癒（例如是整合至現有每分鐘 `lifecycle-scheduler.ts`、設立獨立 worker、抑或於請求抵達時進行原子檢查），屬於**工程架構可靠性設計（Engineering Implementation Architecture）**，不改變業務契約，亦不影響使用者資料權益，不屬於產品政策缺口。

---

## 2. F05 產品凍結：Grok 方案架構反駁與短治理交易評估

已詳細審讀 Grok 交付之 [`launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md)。F05 產品程式碼**維持 100% 凍結**，針對其設計提出以下獨立反駁與共同評估：

### 2.1 反駁一：Retry-only 仍存在重大「永久懸空（Permanent Dangling）」漏洞
- **Grok 提案內容**：Grok 在 §3.1 與 §3.2 主張在發生重複鍵衝突時（`PollReportDuplicateError` 或 `JuryJudgmentDuplicateError`）補跑開案或結案，並主張「不加掃表工作（no scan table）」。
- **AGY 反駁理由**：
  1. **檢舉懸空死鎖**：若第 5 位檢舉人提交檢舉成功入庫，但在呼叫 `maybeOpenJuryCase` 前伺服器崩潰中斷。該檢舉人通常認為檢舉已完成而關閉視窗，不會主動重試。若後續沒有第 6 位合格檢舉人進場（該題恰好累積 5 筆檢舉），該問卷將**永久卡在「已達開案標準卻永遠不開案」的懸空死鎖**。
  2. **陪審結案懸空死鎖（更嚴重）**：第 7 位陪審員送出判定寫入成功，但在呼叫 `resolveJuryCaseIfComplete` 前連線中斷。若該陪審員不再重試，由於陪審席位嚴格限定 7 席，**整個系統在資料庫層級永遠不可能出現第 8 位席位能來觸發提交或重試**！該案件將**永久處於 `status = 'open'` 的未結案死鎖**，第二輪永遠無法開啟，公開日誌永遠無法發布。
  3. **結論**：完全仰賴用戶端的 Retry-only 不能稱作高可用之故障恢復機制。

### 2.2 反駁二：Duplicate 重試與「不足 7 人維持原狀」在邏輯上無法區分
- **Grok 提案內容**：Grok 在 §3.1 宣稱：「重試能補上一次沒跑完的開案，又不會把『當時不足 7 人』補成後來才開案……」
- **AGY 反駁理由**：
  1. 現行程式中，當合格人數不足 7 人時，`maybeOpenJuryCase` 係直接 `return`，在資料庫中**完全零寫入、零標記**。
  2. 當某位檢舉人發起重試並觸發 duplicate 機制時，系統根本無法判斷：先前未開案究竟是因為「當機導致開案未曾執行」，還是「開案已經執行過但因當時不足 7 人而正常返回」！
  3. 若重試時系統中剛好有新用戶註冊而使得合格人數達到 7 人，此時補跑開案，實質上就是將「當時本應維持原狀的案子在事後延後補開」，直接違背了「不足 7 人維持原狀，不事後補開」的治理原則，在邏輯上產生自我矛盾。

### 2.3 共同評估：短治理交易原子化最小方案（Minimal Atomic Governance Transaction）
- **Round 1 結案與 Round 2 成案原子化（Grok §3.3 方案正面肯定）**：
  - Grok 提議將第二輪開案塞入 `completeJuryCase` 的同一個 DB Client 與 Transaction 中（先更新 Round 1 為 `completed`/`upheld`，若合格者 $\ge 7$ 則同交易插入 Round 2 案件與席次，若不足 7 人則僅提交第一輪結案）。
  - **AGY 評估意見**：此方案切中要害，能徹底消除「第一輪已結案提交，第二輪在交易外因崩潰遺失」的斷裂！若 Round 2 插入失敗，整筆交易 Rollback，第一輪維持 `open`，不產生孤兒狀態。
  - **交易長度約束**：該交易僅操作陪審表，耗時極短（數毫秒），完全不涉及 Sharded Counter 或正式選票交易，符合短交易原子性原則。
- **檢舉與判定之原子化方向**：
  - 判定提交（第 7 票）與結案檢查應盡可能收斂於同一個 Repository 原子操作內。若結案失敗，判定寫入一同 Rollback，確保陪審員重試時能乾淨地重新提交並成功結案。
- **歷史孤兒處置原則（Historical Orphans）**：
  - 本次架構強化僅針對未來的 Runtime 執行路徑。
  - 若系統因過去的斷點殘留「Round 1 已 completed/upheld 但無 Round 2」之歷史孤兒，**嚴禁在 Runtime 熱路徑中加入動態臆造補開邏輯**，應單獨列為維護清單或透過專屬離線對賬修補工具處理。

---

## 3. M2E-A / F06 先行放行：RED 成因確認與最小修復指引

總監 Codex 已放行 Grok 先編寫 M2E-A / F06 之 RED 測試。AGY 確認現行代碼之 RED 成因並發布最小修復指引：

### 3.1 RED 測試成因確認（Current Violations）
1. **API 洩漏審議輪次**：[`service.ts:566`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L566) 之 `getJuryAssignment` 顯式回傳 `round: assignment.round`。陪審員若看到 `round === 2`，能推知第一輪已被判成立，破壞盲審。
2. **前端 UI 渲染審議輪次**：[`poll-jury.js:172`](file:///I:/Projects/WWW%20project/public/frontend/poll-jury.js#L172) 渲染 `${POLL_JURY_ROUND_LABEL}：第 ${assignment.round} 輪`，直接向陪審員曝光輪次。
3. **投票頁違規掛載陪審**：[`vote-page.js:607`](file:///I:/Projects/WWW%20project/public/frontend/vote-page.js#L607) 與 [`vote.html:114`](file:///I:/Projects/WWW%20project/public/vote.html#L114) 將陪審面板掛載於 `/vote/:uuid`，陪審員可看見選項與投票表單。
4. **缺乏獨立審查入口**：目前無 `/jury/:pollId` 獨立頁面，無身分驗證與席位指派限制。

### 3.2 最小修復白名單（Minimal Fix Whitelist）
通知 Grok (w5:p5) 依以下白名單進行最小修復，不得越界：
- **產品端檔案（白名單）**：
  - [`src/polls/types.ts`](file:///I:/Projects/WWW%20project/src/polls/types.ts)：`JuryAssignmentResult` 移除 `round` 欄位。
  - [`src/polls/service.ts`](file:///I:/Projects/WWW%20project/src/polls/service.ts)：`getJuryAssignment` 回傳移除 `round`。
  - [`public/frontend/poll-jury.js`](file:///I:/Projects/WWW%20project/public/frontend/poll-jury.js)：移除輪次文字之 DOM 建立與渲染。
  - [`public/frontend/vote-page.js`](file:///I:/Projects/WWW%20project/public/frontend/vote-page.js)：完全移除 `mountPollJury` 模組引用與掛載。
  - [`public/vote.html`](file:///I:/Projects/WWW%20project/public/vote.html)：完全移除 `<aside id="poll-jury-root">`。
  - `public/jury.html`：新增獨立陪審審查 HTML 頁面。
  - `public/frontend/jury-page.js`：新增獨立陪審控制器，掛載 `mountPollJury`，處理身分與無席位提示。
  - [`src/http/server.ts`](file:///I:/Projects/WWW%20project/src/http/server.ts)：僅白名單允許 `GET /jury/:pollId` 與 `GET /frontend/jury-page.js` 靜態路由。
- **測試端檔案（白名單）**：
  - [`tests/polls/g6-poll-jury.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-poll-jury.test.ts)
  - [`tests/http/g6-poll-jury-routes.test.ts`](file:///I:/Projects/WWW%20project/tests/http/g6-poll-jury-routes.test.ts)
  - [`tests/frontend/g6-poll-jury.test.ts`](file:///I:/Projects/WWW%20project/tests/frontend/g6-poll-jury.test.ts)

---

## 4. AGY 獨立驗證要求與真瀏覽器驗證規範

AGY 不接受「僅在靜態代碼中刪除 `round` 欄位通過」作為盲審驗收標準。後續將進行全覆蓋獨立複驗：

### 4.1 核心驗收維度
1. **API 一二輪形狀嚴格同構**：
   - 驗證 Round 1 與 Round 2 之 `/polls/:id/jury-assignment` 回應，均為 `{ assigned: true, poll_id, reason_code }`。
   - 驗證 JSON Payload 中**絕無 `round` 鍵**，且鍵值集合、回傳欄位順序完全一致，杜絕任何 JSON 結構側通道。
2. **其他可觀察旁路全面封閉**：
   - 審查公開治理事件日誌（Round 1 upheld 絕對不可見）。
   - 審查安全診斷日誌（[`safe-diagnostic.ts`](file:///I:/Projects/WWW%20project/src/logging/safe-diagnostic.ts) 之 `recordJuryDiagnostic` 僅記錄 `pollId`, `userId`, `phase`, `error`，無輪次、判定或選項）。
   - 審查問卷公開資訊 API，無案件輪次或進度洩漏。
3. **投票頁徹底解耦**：
   - 靜態源碼與 DOM 檢驗：`vote.html` 與 `vote-page.js` 中無任何 jury 關鍵字。
   - 執行期檢驗：投票頁渲染完成後，DOM 樹中無陪審表單。
4. **獨立頁身分與本人指派限制**：
   - 未認證使用者訪問 `/jury/:pollId` 必須被拒絕（401 / 導向登入）。
   - 已認證但非本案席位之使用者訪問，頁面必須明確提示「目前未被指派為本案陪審員」，**絕不渲染判定表單**。
   - 僅有被抽中且指派給該使用者的席位，始能顯示檢舉理由與送出判定。
5. **足夠題目與規則上下文及進入方式**：
   - 獨立審查頁必須提供陪審員公正裁決所需之完整資訊：問卷標題、問卷說明、被檢舉之理由代碼與規範含義。
   - **防偏導向保證**：審查頁面上**嚴格禁止展示任何選項得票率、累計票數或 Leading Option**。
   - 進入方式記錄：由於社群治理規則尚未規範推播或首頁卡片通知，現階段以專屬路徑 `/jury/:pollId` 作為功能性驗收，並將使用者導流機制記錄於政策待辦。

### 4.2 真實瀏覽器驗證規劃與限制（Real Browser Verification）
- **環境現況**：經查核，工作環境本機已安裝 Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe`）與 Edge（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`）。
- **驗證方式**：
  - 在獨立驗證階段，AGY 將啟動本地 HTTP 測試服務，調用真實 Chrome Headless 模式（透過命令列參數 `--headless --dump-dom` 或專屬腳本）實際載入 `/jury/:pollId` 與 `/vote/:pollId`。
  - 真實驗證 DOM 渲染層次、無障礙屬性（Aria Label）、JavaScript 執行錯誤與表單互動狀態。
- **工具邊界與限制**：若本機無可用之自動化驅動程式（如 Playwright/Puppeteer），AGY 將採用 Node.js 啟動本機測試伺服器配合 Headless Chrome CLI 擷取實際渲染 DOM 與控制台輸出，提供無可爭議之真實瀏覽器渲染證據。

---

## 5. 政策缺口邊界重申（禁止擅增政策）

依據總監 Codex 嚴格命令，本批次**絕對禁止新增未經核准之政策**：
1. **禁止新增超時處分政策**：不擅自增設「陪審 24h 未齊票視為流標」或超時自動判定。
2. **禁止新增席位遞補政策**：不擅自增設「席位失聯補抽候補名單」機制。
3. **禁止新增終局問卷處分政策**：不擅自修改 `polls.status`（如自動轉 `suspended` 或 `correction_pending`），維持既有只寫入公開事件之合約。

---

## 6. 今日停工點與未驗邊界（Stoppage Point & Unverified Boundaries）

依使用者指示，**本日（2026-10-30）正式停止開發與驗證，下週再續**。核心邊界狀態如下：
1. **已取得結果（Preserved Results）**：
   - F05 交易斷點與 Retry-only 漏洞分析完整固化（永久懸空死鎖、不足 7 人無法區分）。
   - F05 短治理交易原子化評估完成（Round 1 結案與 Round 2 成案同交易提交）。
   - 先前盤點之非條文明示推論已全面校正（雙 Admin vs 7 人 Jury、治理狀態公開範圍、恢復排程性質）。
   - M2E-A / F06 盲審洩漏 RED 成因、最小修復白名單與真瀏覽器獨立驗收規範已確立。
2. **目前停工點（Current Stoppage Point）**：
   - 停止新驗證、新測試；不放行 Grok 新實作。
   - 產品程式碼與測試程式碼 100% 保持未修改狀態。
3. **未驗邊界（Unverified Boundaries — 絕不宣稱 PASS）**：
   - **F05（交易斷點與恢復）**：未進入程式碼實作，未執行 DB 測試，維持 `FROZEN / UNVERIFIED`。
   - **F06（盲審洩漏與入口解耦）**：RED 測試未執行，產品未修改，獨立頁與真實瀏覽器驗證尚未跑，維持 `UNVERIFIED / PENDING`。
   - **M2D / F04（Spread Score）**：維持 `SPEC_BLOCKED` 凍結。
   - **F07（檢舉額度與席次鎖）、F11（註冊憑證與帳號邊界）**：尚未啟動。
4. **專屬 PG 測試環境狀態（Dedicated PG Status）**：
   - 本機 Docker Desktop 服務目前未運行（`dockerDesktopLinuxEngine` 離線，`127.0.0.1:5432` 埠口 TCP 未連通）。
   - 專屬隔離容器 `wwwproject-postgres-1`（`fa5330e9e33a`）與專屬 volume（`ce841069f60e...`）於磁碟中**完整保留**，未執行 `down -v`，未刪除任何資料，亦未影響現有共用進程（`open-webui`, `n8n`）。下週重新啟動 Docker 服務後即可恢復連線。

---

## 7. 自查與合規宣告（遵照 AGENTS.md §20）

### 1. 修改檔案
- **更新專屬驗證報告**：
  - [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)（本文件）
- **產品程式碼（`src/`）**：完全零修改（Zero Code Modified）。
- **測試程式碼（`tests/`）**：完全零修改（Zero Code Modified）。
- **Roadmap 檔案**：完全未動（Grok 獨占更新，AGY 絕不同寫）。

### 2. 新增或修改資料表
- **無**。

### 3. 新增或修改 API
- **無**。

### 4. 隱私與完整性檢查
- 本報告所載之盲審消除方案與獨立頁規格，嚴格遵守 Raw Option Linkage Ban，無選民選項關聯。
- 未產生任何耐久數據。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 執行的測試或驗證
- 依指示本日停止，未執行新驗證或新測試。

### 7. 剩餘風險或待辦事項（TODOs for Next Week）
1. **下週重啟對接**：待下週啟動 Docker 服務後，接續推進 M2E-A/F06 之 RED 測試與最小修復驗證。
2. **真瀏覽器獨立複驗**：啟動本地 HTTP 服務以 Headless Chrome 進行 `/jury/:pollId` 與 `/vote/:pollId` 實際 DOM 與盲審查驗。
3. **F05 最小原子化調度**：待總監決定 F05 之交易合併範圍。
4. **M2D 維持凍結**：WWW-M2D 維持 `SPEC_BLOCKED`。

### 8. 是否執行 commit／push
- **否**。完全未執行 `commit`、未執行 `push`、未執行 `deploy`。
