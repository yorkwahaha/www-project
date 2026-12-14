# WWW Project — 邀請試營運操作手冊（Operator Invitation Runbook v1）

**文件路徑：** `docs/operator-invitation-runbook.md`\
**文件性質：** 營運操作指引與驗收審查草案（Operational Runbook Review Draft，非程式碼變更；系統規範仍以 `/AGENTS.md` 及 `docs/www-project-agent-spec-v0.1.md` 為準）\
**適用階段／票號：** `WWW-F11-B1`（M5 邀請試營運運維基準）\
**相關既有營運與架構文件引用：**
- [`docs/www-project-phase-14-admin-auth-deployment-v1.md`](file:///I:/Projects/WWW%20project/docs/www-project-phase-14-admin-auth-deployment-v1.md)：靜態摘要登錄表模式（SHA-256 小寫 hex、只存摘要不存明文 token、啟動時 Fail-Closed 驗證原則）。
- [`docs/abuse-review-runbook-v1.md`](file:///I:/Projects/WWW%20project/docs/abuse-review-runbook-v1.md)：隱私邊界（絕不追蹤或重建投票選項）、粗粒度濫用事件與個案審查。
- [`docs/www-project-phase-274-public-mvp-manual-release-handoff-operator-checklist-plan-v1.md`](file:///I:/Projects/WWW%20project/docs/www-project-phase-274-public-mvp-manual-release-handoff-operator-checklist-plan-v1.md)：發布前置檢查清單、操作員停止條件、各節負責人占位規範。
- [`docs/launch-f11-assessment.md`](file:///I:/Projects/WWW%20project/docs/launch-f11-assessment.md)：帳號流程現況與規格缺口盤點報告。

---

## 1. 手冊定位、發布門禁與安全紅線

### 1.1 目的與適用範圍
本手冊旨在為 **WWW Project M5 邀請試營運** 提供標準化、安全的營運操作步驟。M5 試營運採用「預配邀請憑證（Pre-provisioned Bearer Credentials）」機制，由系統運維人員預先配置合法使用者名額，受邀者憑專屬邀請憑證（單次帶外交付，可重複使用至到期或撤銷）完成身分登記並登入系統。

### 1.2 營運安全紅線（Non-Negotiable Guardrails）
所有執行人員必須嚴格遵守以下安全規範：
1. **嚴禁儲存或提交真實機密（No Real Secrets in Git/Logs/Shell）**：本手冊內所有命令、Token、UUID、摘要、Cookie 皆為**審查草案與假資料占位符**（如 `EXAMPLE-INVITE-TOKEN-DO-NOT-USE`），絕對禁止將生產環境真實明文 Token 寫入版本庫、日誌、Issue、共享通訊軟體、命令列歷史（shell history）或程序清單參數中。嚴格禁止將包含機密的環境變數在終端命令列中直接展開（如 `-H "Authorization: Bearer $TOKEN"` 仍會暴露於系統程序清單 `ps` 與命令列日誌中）。
2. **嚴禁執行 TRUNCATE 清空資料庫（TRUNCATE Ban）**：嚴格禁止對資料庫執行 `TRUNCATE` 或無差別清空。依據 `AGENTS.md` §11，`admin_decision_logs` 必須長期保留供 Phase 2 審計與勾結偵測；`abuse_audit_events` 亦屬關鍵稽核資料，清空將破壞治理不可篡改性。
3. **嚴禁發放新帳號頂替遺失憑證（No Account Replacement Ban）**：投票防重機制在資料庫層級依賴 `poll_vote_tokens` 之 `(user_id, poll_id)` 唯一約束，該約束僅保證同一帳號在同一問卷且 vote token 未被清理的保留歷史範圍內不重複投正式票，並不等同於自然人物理身分唯一。若以發放新 `user_id` 方式「頂替」遺失帳號，該自然人將可在同一問卷持新帳號投下第二張正式票，直接破壞一人一票原則。
4. **審查草案原則（Review Draft Only）**：本手冊提供之命令僅供營運流程審查與演練參考；本手冊之編寫**不代表已被授權發放憑證、修改生產資料庫或執行服務重啟**。
5. **真實標記缺口（Explicit GAP Marking）**：若某項運維操作在現有系統中缺乏安全機制（例如批次在線撤銷、自助帳號復原），本手冊**一律明確標註為 GAP**，絕不捏造或虛構不存在的功能。

---

## 2. 現有伺服器環境配置前置條件（Prerequisites）

在啟動提供受邀者註冊與登入的服務程序前，必須完成以下環境變數與系統條件配置：

### 2.1 環境變數配置規格

| 環境變數名稱 | 必填性 | 說明與格式要求 |
|---|---|---|
| `APP_ENV` | **必填** | 必須設為 `production`。在此模式下，系統會嚴格拒絕 `X-User-Id` 偽造標頭與 `creator_session` 偽造 Cookie。 |
| `DATABASE_URL` | **必填** | PostgreSQL 連線字串。登入 Session 儲存（`user_sessions`）與使用者資料（`users`）依賴此連線。 |
| `USER_AUTH_CREDENTIALS_JSON` | **必填** | 預配使用者憑證登錄表之單行 JSON 字串（詳見 2.2 節）。若未設定或為空字串，程序仍會啟動，但所有 Bearer 認證停用，註冊與登入路由不掛載並回傳 404；若 JSON 格式錯誤、非陣列、空陣列 `[]`、UUID 非法、重複 digest 或日期無法解析，程序於啟動時以 Fail-Closed 原則拋錯拒絕啟動。 |
| `LOGIN_SESSION_ALLOWED_ORIGINS_JSON` | **必填** | 允許發起登入/註冊請求的 Origin 白名單 JSON 陣列（例如 `["https://whatwewonder.example.org"]`），防範 CSRF 跨站攻擊。若未設定或為空陣列 `[]`，程序不會崩潰，但所有登入與註冊請求均會回傳 403；驗收前必須確認非空。 |
| `PORT` | 選填 | 服務監聽連接埠（預設為 `3000`）。 |

### 2.2 `USER_AUTH_CREDENTIALS_JSON` 結構與靜態摘要登錄表

比照 [`docs/www-project-phase-14-admin-auth-deployment-v1.md`](file:///I:/Projects/WWW%20project/docs/www-project-phase-14-admin-auth-deployment-v1.md) 的管理員摘要登錄模式，本系統在伺服器端**只保存 Token 的 SHA-256 摘要**，不保存明文 Token：

```json
[
  {
    "user_id": "00000000-0000-4000-8000-000000000001",
    "token_sha256": "8c72b8acef1c0e03593fbea9c086db46a230217aa39c7598ce99a3538bb0ad75",
    "expires_at": "2026-12-31T23:59:59.000Z",
    "revoked_at": null
  },
  {
    "user_id": "00000000-0000-4000-8000-000000000002",
    "token_sha256": "1111111111111111111111111111111111111111111111111111111111111111",
    "expires_at": "2026-12-31T23:59:59.000Z",
    "revoked_at": null
  }
]
```

- **欄位規則**：
  - `user_id`：合法 UUIDv4 字串，代表預先配發給該受邀者的固定身分標識。
  - `token_sha256`：由 32-byte CSPRNG 產生之不透明 Token 經 UTF-8 SHA-256 計算所得之 64 字元小寫 hex 字串。
  - `expires_at`：ISO 8601 UTC 時間字串，過期後憑證於請求比對時自動失效。
  - `revoked_at`：ISO 8601 UTC 合法日期時間字串或 `null`。填入合法日期時間字串並重新啟動服務程序載入新快照後正式生效（程序無執行期動態熱重載機制；任何非 `null` 且合法的日期字串均會在啟動快照中標記作廢，請勿填寫未來時間試圖預約撤銷）。
- **啟動保護（Fail-Closed）**：若 JSON 格式錯誤、非陣列、空陣列 `[]`、UUID 格式非法、包含重複 `token_sha256` 或日期無法解析，服務程序將**直接拋出異常拒絕啟動**。注意：已過期憑證（`expires_at` 在過去）不會阻止服務啟動，而是在每次請求比對時於執行期 Fail-Closed 拒絕。

### 2.3 操作停止條件與當前負責人
- **停止條件（Stop Conditions）**：
  1. 若 `USER_AUTH_CREDENTIALS_JSON` 解析失敗（格式錯誤、非陣列、空陣列、UUID 非法、重複 digest、日期無法解析）導致程序崩潰，**立即停止**，檢查 JSON 格式與轉義字元，嚴禁略過檢查強制上線。
  2. 若 `DATABASE_URL` 無法連線或缺少 `migrations/` 之 `user_sessions` 表，**立即停止**。
- **配置負責人：** `[待填／待指定]`
- **安全覆核人：** `[待填／待指定]`

---

## 3. 憑證安全產生、保管與帶外交付指引（Secure Storage & OOB Delivery）

### 3.1 離線分離產生原則
1. **離線環境產生**：所有預配憑證的 Token 與金鑰產生工作，必須在**與互聯網隔離或受信任的專用運維設備**上進行，禁止在測試伺服器或未授權的雲端終端機上執行。
2. **高熵亂數來源**：明文 Token 必須使用密碼學安全偽亂數生成器（CSPRNG，例如 32 bytes 高熵二進位轉 base64url 或 hex），嚴禁使用時間戳、序列號或人為編造字串。
3. **明文與摘要嚴格分離**：
   - **伺服器端環境變數**：僅接收包含 `token_sha256` 的登錄表 JSON，絕對不得包含明文 Token。
   - **交付名冊**：僅包含「受邀者代號、UUID、專屬明文 Token」，交付完畢後必須妥善封存於受控密鑰保管庫（Password Manager / KMS）。受邀者可重複使用該 Token 至過期或撤銷（例如先用於註冊，後續用於登入換發 Session）。

### 3.2 帶外（Out-of-Band）單次交付流程
1. **單一渠道與端到端加密**：明文 Token 應透過受信任的帶外管道（如面對面密封信封、端到端加密通訊軟體單次閱後即焚訊息）交付給特定受邀者。
2. **防呆說明**：隨附交付指引應提醒受邀者：「此憑證為個人專屬通行代碼，遺失無法補發；請於受信任個人裝置上完成註冊與登入」。
3. **禁止歷史殘留**：交付操作人員嚴禁將明文 Token 保留在本機 shell history、剪貼簿或公共共享文件夾中。

### 3.3 反女巫邊界與限制（Anti-Sybil Boundary）
- **不記名代碼之轉移限制**：預配 Bearer 憑證本質為 Possession Factor（持有物因素）。若受邀者將代碼轉交、出借或販售給第三方，系統**無法在連線時主動識別使用者物理身分是否已更換**。
- **註冊個資（PII）邊界**：受邀者註冊時需填寫 `display_name`、`birth_year_month`、`residential_region`。這些欄位屬於 PII，但 M5 試營運中**未接入外部官方身分驗證（如 TW FIDO、自然人憑證或簡訊認證）**。因此，目前反女巫機制僅依賴「受邀者名單總量管制」與「一人一票 `poll_vote_tokens` 資料庫約束」，無法保證 100% 杜絕受邀代碼私下轉移。

### 3.4 操作停止條件與當前負責人
- **停止條件（Stop Conditions）**：
  1. 若發現明文 Token 曾以未加密形式進入 Git 提交、公開 Slack/Discord、或未授權日誌中，**立即停止發放**，該批憑證全數標記為作廢重產。
- **發放負責人：** `[待填／待指定]`
- **稽核負責人：** `[待填／待指定]`

---

## 4. 註冊 $\rightarrow$ 登入 $\rightarrow$ 登出 端到端驗收步驟與證據檢核（審查草案）

> [!IMPORTANT]
> **審查草案與安全操作紅線：**
> 1. 下列 curl、-H 標頭與命令列示範均為**假資料審查草案**，所有 Token、Session ID、UUID 均為無效占位符（Placeholder），切勿直接用於生產環境。
> 2. **嚴格禁止將真實明文 Token、Session Token 直接作為命令列參數（如 `curl -i -H "Authorization: Bearer <real-token>"`）執行**！在終端命令列直接傳遞真實 Token 會導致機密殘留於命令列歷史紀錄（shell history）、系統程序清單（`ps`）或反向代理日誌中。**亦嚴格禁止將包含機密的環境變數在命令列中直接展開**（例如 `-H "Authorization: Bearer $TOKEN"` 在 shell 展開後仍會進入系統程序 argv 列表與程序清單）。若未來經授權進行真值驗證，必須改採受控安全檔案（如 `curl --config`、`-H @file`）或專用受控 wrapper 讀取傳遞，禁止在命令列中裸露傳遞。

### 4.1 Step 1：受邀者身分註冊（`POST /registration`）
受邀者取得明文 Token 後，首次進入系統需提交基本個人資料完成帳號建立。

- **審查呼叫草案**：
  ```bash
  # 審查草案：使用 Bearer 預配憑證進行帳號註冊（注意：註冊不發行 Session Cookie）
  curl -sS -i -X POST "https://whatwewonder.example.org/registration" \
    -H "Origin: https://whatwewonder.example.org" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer EXAMPLE-INVITE-TOKEN-DO-NOT-USE" \
    -d '{
      "display_name": "驗收測試者",
      "birth_year_month": "1990-01",
      "residential_region": "TW-TPE"
    }'
  ```
- **預期成功回應**：
  - HTTP 狀態碼：`201 Created`
  - Body 內容：`{"registered":true,"login_required":true}`
  - **重要邊界**：回應**不得**包含 `Set-Cookie`（註冊與登入嚴格解耦，註冊成功不等於自動登入）。
- **預期失敗行為**：
  - 缺少或錯誤 Bearer Token $\rightarrow$ `401 {"error":"REGISTRATION_AUTH_REQUIRED","message":"Registration credential verification failed"}`
  - 重複提交註冊（同一 `user_id` 已存在於 `users` 表） $\rightarrow$ `409 {"error":"REGISTRATION_CONFLICT","message":"Registration cannot be completed for this credential"}`
  - Origin 不在白名單 $\rightarrow$ `403 {"error":"REGISTRATION_ORIGIN_REJECTED","message":"Registration origin is not allowed"}`

<a id="registration-after-disconnect"></a>

**註冊送出後遇到切版斷線**。等服務恢復就緒，請受邀者用原邀請憑證執行下方的明示登入。伺服器可能已建立帳號，即使瀏覽器沒有收到 201。若已重送註冊並收到 409，也走同一登入流程。登入若被拒，請操作方核對憑證與原帳號狀態。確認憑證有效且帳號尚未建立時，用同一憑證重新註冊。見 [R4 排空演練](./launch-local-candidate.md)。

### 4.2 Step 2：建立登入 Session（`POST /login/session`）
已完成註冊的受邀者，以同一 Bearer 憑證向伺服器換取瀏覽器 Session Cookie。

- **審查呼叫草案**：
  ```bash
  # 審查草案：以同一 Bearer 換取 12 小時 HttpOnly Cookie
  curl -sS -i -X POST "https://whatwewonder.example.org/login/session" \
    -H "Origin: https://whatwewonder.example.org" \
    -H "Authorization: Bearer EXAMPLE-INVITE-TOKEN-DO-NOT-USE" \
    -H "Content-Type: application/json"
  ```
- **預期成功回應**：
  - HTTP 狀態碼：`201 Created`
  - 關鍵 Headers：
    ```text
    Set-Cookie: www_session=EXAMPLE-SESSION-TOKEN-DO-NOT-USE; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200
    ```
  - Body 內容：`{"authenticated":true,"expires_at":"2026-11-01T02:33:00.000Z"}`
- **預期失敗行為**：
  - 帳號尚未於 Step 1 註冊，或 `users.status !== 'active'`（停權帳號） $\rightarrow$ `401 {"error":"LOGIN_AUTH_REQUIRED","message":"Login credential verification failed"}`

### 4.3 Step 3：登入狀態驗證（`GET /users/me`）
瀏覽器後續攜帶 Session Cookie 訪問受保護路由。

- **審查呼叫草案**：
  ```bash
  # 審查草案：攜帶 Cookie 驗證登入狀態
  curl -sS -i "https://whatwewonder.example.org/users/me" \
    -H "Cookie: www_session=EXAMPLE-SESSION-TOKEN-DO-NOT-USE"
  ```
- **預期成功回應**：
  - HTTP 狀態碼：`200 OK`
  - Body 內容：`{"user_id":"00000000-0000-4000-8000-000000000001","display_name":"驗收測試者"}`
- **驗證檢查點**：
  - 伺服器端資料庫 `user_sessions` 表中該筆 session 之 `last_used_at` 應滑動更新為當前時間。

### 4.4 Step 4：登出與 Session 撤銷（`DELETE /login/session`）
使用者主動登出，撤銷當前裝置的 Session。

- **審查呼叫草案**：
  ```bash
  # 審查草案：主動登出
  curl -sS -i -X DELETE "https://whatwewonder.example.org/login/session" \
    -H "Origin: https://whatwewonder.example.org" \
    -H "Cookie: www_session=EXAMPLE-SESSION-TOKEN-DO-NOT-USE"
  ```
- **預期成功回應**：
  - HTTP 狀態碼：`204 No Content`
  - 關鍵 Headers：
    ```text
    Set-Cookie: www_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax; Max-Age=0
    ```
- **驗證檢查點**：
  - 資料庫 `user_sessions` 表對應列之 `revoked_at` 應寫入時間戳（非 NULL）。
  - 再次以相同 Cookie 呼叫 `GET /users/me` 應回傳 `401 {"error":"AUTH_REQUIRED","message":"User authentication is required"}`。

### 4.5 驗收合格標記與停止條件
- **驗收合格標準（All PASS）**：
  - 1 筆憑證順利走完 Step 1 $\rightarrow$ Step 2 $\rightarrow$ Step 3 $\rightarrow$ Step 4；
  - 重複 Step 1 確實驗證 409 防重；
  - 登出後 Cookie 確實無法再次存取；
  - 整個驗收過程伺服器日誌**絕無打印明文 Token**。
- **停止條件（Stop Conditions）**：
  1. 若任一步驟出現 `500 Internal Server Error`，**立即停止驗收**並查閱錯誤日誌。
  2. 若發現 `Set-Cookie` 缺少 `HttpOnly` 或 `Secure` 屬性，**立即停止**，檢查反向代理與 TLS 轉發標頭配置。
- **驗收操作員：** `[待填／待指定]`
- **驗收審查人：** `[待填／待指定]`

---

## 5. 撤銷三層架構運維差異對照（Three-Tier Revocation Runbook）

系統目前在不同抽象層級的撤銷能力具有非對稱性，運維人員必須清楚理解每層的影響範圍與局限：

| 撤銷層級 | 操作方式與觸發點 | 影響範圍 | 運維限制與架構邊界 | 狀態標記 |
|---|---|---|---|---|
| **第一層：單一 Session 撤銷** | 使用者或客戶端呼叫 `DELETE /login/session` | **僅限當前單一 Session** | 於資料庫 `user_sessions` 標記 `revoked_at = now`。該使用者在其他瀏覽器或裝置上的 Session 依然有效。 | **已實作 (Active)** |
| **第二層：全部 Sessions 撤銷** | 批次將該使用者所有活躍 Session 標記作廢 | 該 `user_id` 的所有裝置 Session | **應用層完全未實作批次撤銷 API**。<br>運維應急可透過手動更新 DB 將 `users.status` 設為 `'suspended'`，這會使 Cookie 路徑（`resolveUserSession`）後續查驗失敗拒絕存取。正式投票、登入、`/users/me`、檢舉、Reference Answer 與新陪審判定各自檢查 active 狀態。`submitQualityFeedback` 仍須依第三層撤銷 Bearer 並重啟程序來阻斷後續寫入。<br>**重大限制與警示**：此操作**不保證取消資料庫更新前已在執行中的請求（in-flight requests）**；若為多實例部署，須確認處置覆蓋所有部署實例，並撤銷該 user 的所有有效憑證。若僅停權 `users.status` 而未同步手動將 `user_sessions` 之 `revoked_at` 標記作廢，日後若恢復帳號為 `active`，未過期的活躍 session 將會復活！因此必須配合執行 `UPDATE user_sessions SET revoked_at = NOW()`（交叉引用 §6.2 交易 SQL）。 | **GAP（功能缺失，需依賴手動 DB 應急）** |
| **第三層：Bearer 預配憑證撤銷** | 編輯 `USER_AUTH_CREDENTIALS_JSON`，逐一撤銷該 `user_id` 名下**所有** Bearer 憑證項目（因 `USER_AUTH_CREDENTIALS_JSON` 僅要求 `token_sha256` 唯一，不限制同一 `user_id` 配置多組憑證，因此必須作廢名下全部有效憑證），將其 `revoked_at` 填入合法 ISO 時間戳，並**重新啟動所有服務實例程序載入新快照** | 該 `user_id` 名下所有 Bearer 憑證直通與換發 Session 權限 | **改 env 重啟不自動撤銷既有 Cookie**：因為 Cookie 路徑僅查驗資料庫 `user_sessions` 表，先前已發出的 Session 在 12 小時 TTL 內**依然通行**！若要徹底撤銷，運維必須同時至資料庫手動作廢該 `user_id` 的所有 Session；且重啟同樣**不保證取消已在執行中的 in-flight 請求**。 | **需重啟所有實例 (Partial Gap)** |

### 5.1 運維關鍵隔離與異步警示
1. **Bearer 撤銷不會清理資料庫 Session**：若僅修改環境變數重啟伺服器，已持有有效 Cookie 的攻擊者或舊裝置仍可繼續操作，直到 12 小時過期。
2. **資料庫停權僅阻斷 Cookie 與部分業務層，Bearer 解析層僅查快照**：手動停權使用者時，必須同時配合 Bearer 憑證的環境變數標記與所有程序實例重啟，以確保全面封鎖。
3. **無 In-Flight 撤銷保證**：所有撤銷操作僅對後續到達的請求生效，系統不具備強行中斷已進入伺服器並正在執行中請求的能力。

### 5.2 操作停止條件與當前負責人

**R5 還原與切換。** 先隔離還原庫。在重新開放帳號流量前，依操作紀錄核對備份後發生的停權、Session 撤銷及憑證登錄表異動，並逐實例確認載入最新設定；缺乏可核對的紀錄時維持隔離。正常啟動後從受信任的工作站執行 `node scripts/check-no-vote.mjs <HTTPS來源>`，確認 readiness、投票頁停收及匿名帳號路徑。此唯讀檢查不能代替人工撤銷驗收。切換失敗時維持入口停寫，R4 仍可接票，不可當成 R5 的無票回退包。[R5 封裝及隔離還原收據](./launch-local-candidate.md#r5-no-vote)

- **停止條件（Stop Conditions）**：
  1. 若進行第三層撤銷重啟服務後，未同步核查並清理資料庫中對應之活躍 Session，**視為撤銷未閉環，應急程序不得結案**。
- **撤銷執行人：** `[待填／待指定]`
- **安全覆核人：** `[待填／待指定]`

---

## 6. 憑證外洩應急操作（Emergency Incident Response）

本機合成資料演練已驗證兩個實例、兩組 Bearer、兩個 Session 的五步人工撤銷。對照帳號在兩個實例仍可使用。正式操作的人員與環境依本節待填項目處理。見 [R4 驗收收據](./launch-local-candidate.md)。

當接獲使用者回報或監控系統警示「預配憑證明文外洩」時，執行人員應依照以下應急程序處置：

### 6.1 應急處置階段流（審查草案）

```mermaid
flowchart TD
    A["接獲憑證外洩通報"] --> B["核實外洩之 user_id 與 Token 摘要"]
    B --> C["步驟 1：資料庫應急停權<br>(阻斷現有 Cookie 與核心業務操作)"]
    C --> D["步驟 2：手動清理 user_sessions<br>(作廢該 user_id 所有活躍 Session，防日後復活)"]
    D --> E["步驟 3：更新 USER_AUTH_CREDENTIALS_JSON<br>(標記該 user_id 名下所有憑證 revoked_at)"]
    E --> F["步驟 4：重新啟動服務程序<br>(使記憶體快照生效，徹底阻斷 Bearer 及殘餘 GAP 路徑)"]
    F --> G["步驟 5：外洩事件稽核記錄與結案審查"]
```

### 6.2 具體應急操作細節（審查草案）

> [!CAUTION]
> 下列 SQL 與操作僅為審查草案。在生產環境執行任何資料庫操作前，必須獲得雙人覆核授權，且嚴格禁止執行 `TRUNCATE`。

1. **資料庫應急阻斷（立即生效，無需重啟）**：
   - 審查 SQL 草案：
     ```sql
     -- 審查草案：將該使用者設為 suspended，並作廢其所有活躍 session
     BEGIN;
     UPDATE users
        SET status = 'suspended', updated_at = NOW()
      WHERE id = '00000000-0000-4000-8000-000000000001'
        AND status = 'active';

     UPDATE user_sessions
        SET revoked_at = NOW()
      WHERE user_id = '00000000-0000-4000-8000-000000000001'
        AND revoked_at IS NULL;
     COMMIT;
     ```
   - **效果**。後續 Cookie 請求、正式投票、檢舉與新陪審判定會依帳號狀態拒絕。品質回饋等尚無帳號狀態守門的 Bearer 路徑須在所有實例重啟後才受憑證撤銷阻斷。多實例須涵蓋所有節點，並作廢該 `user_id` 的所有活躍 Session。資料庫更新前已在執行的請求仍可能完成。
2. **組態更新與程序重啟（阻斷 Bearer 根源）**：
   - 於伺服器配置中更新 `USER_AUTH_CREDENTIALS_JSON`，**逐一找出該 `user_id` 名下的所有有效憑證項目**（注意：同一 `user_id` 可能存在多組不同 `token_sha256` 之憑證項目），將其全部標註 `"revoked_at": "2026-10-31T00:00:00.000Z"`（必須填入合法 ISO 8601 UTC 日期格式；示例時間為過去時間，任何非 `null` 且合法的日期字串均會在啟動快照載入時即刻生效，切勿填入未來時間試圖預約作廢；需在所有實例程序重新啟動載入新快照後生效）。
   - 執行服務優雅重啟（Graceful Restart），使所有伺服器實例載入最新快照。
   - **檢查點與效果**：徹底阻止該 `user_id` 名下所有 Bearer 憑證再次用於後續呼叫 API 或登入換發新 Session，並阻斷殘餘 GAP 路徑；同樣不影響重啟前已在執行中的請求。**程序重啟後必須執行檢查點驗證**：確認該 `user_id` 名下已無任何有效（未作廢且未過期）之 Bearer 憑證殘留，並測試該 `user_id` 所持有的所有舊 Bearer Token 均被拒絕（401）。

### 6.3 應急架構缺口標明（GAP）
- **GAP-1：缺乏在線動態撤銷機制**：目前系統無管理員在線動態撤銷 Bearer 憑證的端點，必須依賴「修改環境變數 + 重啟伺服器程序」，存在重啟期間服務抖動之維運成本。
- **GAP-2：缺乏自動聯動清理**：更新環境變數無法自動聯動資料庫清理既有 Session，高度依賴運維人員手動執行 SQL，存在人為疏漏風險。
- **GAP-3：部分下游路徑未檢查使用者 status**。`submitQualityFeedback` 在身分解析放行後未單獨檢查 `users.status === 'active'`，在完成 env 撤銷及程序重啟前仍有暴露窗口。`submitJuryJudgment` 現已在寫入交易內檢查帳號狀態。

### 6.4 操作停止條件與當前負責人
- **停止條件（Stop Conditions）**：
  1. 若更新 `USER_AUTH_CREDENTIALS_JSON` 時未保留完整的其他受邀者清單，導致其他合法憑證遺失，**立即停止部署**，回滾配置。
  2. 若資料庫連線逾時或交易中斷，**立即回滾**，確認無半套更新。
- **應急指揮官：** `[待填／待指定]`
- **DB 操作員：** `[待填／待指定]`

---

## 7. 帳號復原政策與投票防重防女巫不可繞過性（Account Recovery & Sybil Integrity）

### 7.1 約束邊界：同帳號防重約束與自然人唯一性的區隔
在 WWW Project 中，正式投票防重機制在資料庫核心約束實現為：
```sql
-- 參照 migrations/004_phase3_official_vote.sql
CONSTRAINT poll_vote_tokens_user_id_poll_id_key UNIQUE (user_id, poll_id)
```
- **約束範圍與邊界**：此約束保證「同一帳號（`user_id`）在同一題目（`poll_id`）且 vote token 未被清理的留存歷史範圍內，無法重複寫入正式票」。該約束**僅為帳號層級防重，並不等同於自然人物理身分唯一**（若一人持有或獲發多組帳號，資料庫約束無法感知；若將來發生資料表重置或 token 清理，防重邊界亦受限於留存歷史）。
- **發放新帳號頂替之致命後果**：若使用者遺失憑證後，運維人員以「新發放一個 Bearer 憑證與新 `user_id`」的方式處理，該名使用者在技術上將持有一組全新帳號，能夠繞過同帳號防重約束在同一題目再次投票，造成實質一人重複投票之重大完整性破壞。

### 7.2 現有系統能力缺口（GAP）
- **GAP-4：完全無自助帳號復原機制**：系統完全沒有「忘記密碼／憑證尋回」、「備用安全碼」或「外部聯絡管道驗證碼找回」等自助復原能力。

### 7.3 遺失處置暫行規範（核實條件仍待人類政策批准之保守準則）
目前帳號復原之核實標準、身分驗證途徑與換發政策**完全未定案，仍待人類治理決策者正式批准**。在人類決策者正式批准之前，運維人員必須遵守以下保守準則：
1. **嚴禁逕行開立新 `user_id` 供舊使用者重新註冊**。
2. 試營運期間無正式自助復原機制，若遺失憑證原則上不予受理換發；若特殊情況經人類決策者專案批准維持原 `user_id` 換發，唯一的理論路徑是**維持原 `user_id`**，並為其重新派生一組全新的 Token SHA-256 摘要替換原環境變數設定。**替換後仍需重新啟動所有服務實例程序載入新快照方能生效（程序無動態重載）**。
3. **冒領與社交工程重大風險**：由於目前缺乏第三方強認證（如 FIDO / 簡訊），人工身分核實具極高被社交工程冒領的風險。在缺乏人類決策者核准的正式審驗標準前，嚴禁私下換發憑證。

### 7.4 操作停止條件與當前負責人
- **停止條件（Stop Conditions）**：
  1. 任何試圖透過開立新 `user_id` 來解決憑證遺失問題的操作，**一律嚴格禁止並立即中止**。
- **政策負責人：** `[待填／待指定]`
- **復原審查人：** `[待填／待指定]`

---

## 8. 營運紀律、禁止 TRUNCATE 警示與交付自查清單

### 8.1 營運資料處置紀律：嚴格禁止 TRUNCATE
在試營運測試或輪替期間，若需要清理測試數據，必須嚴格遵守以下邊界：
- **嚴禁全庫 TRUNCATE**：
  - `admin_decision_logs` 資料表（`migrations/007_phase6b_admin_correction_foundation.sql:59-81`）為依據 `AGENTS.md` §11 明訂長期保留供 Phase 2 審計與勾結偵測之關鍵日誌，**絕對不可清空**。
  - `abuse_audit_events` 資料表（`migrations/013_phase317_production_abuse_controls_foundation.sql:26`）為防範濫用與個案審查之稽核依據，**絕對不可清空**。
- 若未來經正式授權進行測試業務資料清理，亦僅能限縮於投票票數與測試問卷等純業務資料表，絕不可波及審計與治理紀錄。

### 8.2 操作員交接檢查清單（Checklist）

**目前停止條件（2026-12-02）**　R4 正式投票的資料列版本可能連回個人選項。在儲存設計通過隱私與原子性審查前，請維持停止邀請真實投票，勿以含票資料進行備份或切版驗收。無票合成環境仍可演練註冊、登入與還原。見[發布阻塞與解除條件](./www-project-launch-roadmap-2026-10-29.md)。

- [ ] 本操作手冊內所有命令均已確認為審查草案，無硬編碼真實 Token。
- [ ] 伺服器配置已設定 `APP_ENV=production`。
- [ ] `USER_AUTH_CREDENTIALS_JSON` 已完成離線摘要計算，伺服器環境中無明文 Token。
- [ ] 離線產生的明文 Token 與發放名冊已妥善存放於受控密鑰保管庫。
- [ ] 驗收程序覆核員已完成 4 步端到端流程演練審查。
- [ ] 應急處置流程之資料庫停權與環境變數重啟兩道防線已明確交接。
- [ ] 參與人員明確知悉「禁止開立新 `user_id` 頂替」與「嚴禁全庫 TRUNCATE」之紅線。
- [ ] 所有停止條件與各節責任人占位符已列明。

---

## 9. 交付自查與紀律聲明

1. **修改與新增檔案**：
   - 新增：[`docs/operator-invitation-runbook.md`](file:///I:/Projects/WWW%20project/docs/operator-invitation-runbook.md)
   - 修正：[`docs/launch-f11-assessment.md`](file:///I:/Projects/WWW%20project/docs/launch-f11-assessment.md)（三處措辭收尾及下游狀態檢查邊界補正）
2. **資料庫與 API 變更**：無新增或變更任何資料表；無新增或變更任何 API。產品代碼（`src/`）、前端（`public/`）、測試（`tests/`）、遷移（`migrations/`）**100% 保持凍結**。
3. **隱私與選項聯結禁令自查（Raw Option Linkage Ban）**：
   - 經檢查，本手冊未引導建立任何選項與使用者身分之關聯；
   - 嚴格遵守 `AGENTS.md` §3 與 §20。
4. **日誌／指標／APM／錯誤 Payload 自查聲明**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
5. **Git 與發布狀態**：未執行任何 `git commit`、`git push` 或部署；不自行派發下一張票。
