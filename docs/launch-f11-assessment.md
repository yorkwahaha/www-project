# WWW-F11-A 帳號流程現況與規格缺口盤點報告（R1 修訂版）

- **日期**：2026-10-31
- **票號**：`WWW-F11-A`（帳號流程現況與規格缺口盤點 R1 修訂版）
- **分工角色**：
  - **總監（統籌派工／最終驗收裁定／Roadmap 獨占）**：Codex `w6:p2`（獨占 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）
  - **唯讀複核者**：OpenCode `w6:p6`
  - **唯一盤點報告撰寫者**：AGY `w6:p4`（獨占本檔案 [`docs/launch-f11-assessment.md`](file:///I:/Projects/WWW%20project/docs/launch-f11-assessment.md)）
- **約束狀態**：
  - 產品程式碼（`src/`）、公開靜態檔（`public/`）、測試（`tests/`）、遷移（`migrations/`）與既有文件**100% 凍結零修改**。
  - 嚴守 `AGENTS.md` 三大核心原則與 Raw Option Linkage Ban，不輸出任何真實金鑰、憑證明文或機密。
  - 不發明未經核准的新 auth 政策、不執行外部帳號操作。
  - Scoped 驗證計數嚴格維持 **8/12**；未執行 `git commit`、`git push` 或部署。

---

## 1. 執行綱要與盤點範疇

依據 Roadmap（[`docs/www-project-launch-roadmap-2026-10-29.md:164, 198, 227`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md#L164)）與治理規則（[`docs/www-project-community-governance-rules-v1.md:70`](file:///I:/Projects/WWW%20project/docs/www-project-community-governance-rules-v1.md#L70)）：
- 現行程式碼的身分體系為**邀請試營運（M5）預配憑證機制（Pre-provisioned Credential Mechanism）**，並非一般民眾自由註冊的開放系統。
- 本報告聚焦審閱 [`src/app.ts`](file:///I:/Projects/WWW%20project/src/app.ts)、[`src/auth/production-credential-verifier.ts`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts)、[`src/auth/user-auth-resolver.ts`](file:///I:/Projects/WWW%20project/src/auth/user-auth-resolver.ts)、[`src/http/registration-routes.ts`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts)、[`src/http/login-session-routes.ts`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts) 與 [`src/user-sessions/repository.ts`](file:///I:/Projects/WWW%20project/src/user-sessions/repository.ts)。
- 盤點註冊、登入、會話解析、三層撤銷、復原與邀請配置之現狀，標註行號與實跑測試命令，客觀分析待決政策與風險，區分發布門禁與便利工具，並提出最多一張最小後續工程票建議。

---

## 2. 帳號流程呼叫鏈與現有能力現況

### 2.1 伺服器啟動與憑證驗證器（Startup & Fail-Closed）
- **實作位址**：[`src/app.ts:37-71`](file:///I:/Projects/WWW%20project/src/app.ts#L37-L71)、[`src/auth/production-credential-verifier.ts:22-80`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L22-L80)
- **環境變數契約**：`USER_AUTH_CREDENTIALS_JSON`（JSON 字串陣列，每筆包含 `token_sha256` 64-hex、`user_id` UUID、`expires_at` ISO 字串、可選 `revoked_at` ISO 字串）。
- **Fail-Closed 邊界**：
  - 若環境變數未提供或為空，`createProductionCredentialVerifierFromEnv()` 回傳 `undefined`（[`src/auth/production-credential-verifier.ts:62-65`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L62-L65)）。
  - `src/app.ts:58-71` 依此將 `loginSession` 與 `registration` 設為 `undefined`。
  - HTTP 伺服器於 `/login/session` 與 `/registration` 遇到未設定時回傳 `404 NOT_FOUND`（[`src/http/server.ts:327-329, 348-350`](file:///I:/Projects/WWW%20project/src/http/server.ts#L327-L329)）。
- **安全防護**：
  - 讀取 `Authorization: Bearer <token>`（[`src/auth/production-credential-verifier.ts:86-93`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L86-L93)）。
  - 使用 `node:crypto.timingSafeEqual` 防範時序側信道（[`src/auth/production-credential-verifier.ts:47`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L47)）。
  - 要求 `credential.revokedAt === null` 且 `credential.expiresAt.getTime() > now.getTime()`（[`src/auth/production-credential-verifier.ts:48-49`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L48-L49)）。
  - 啟動時檢查重複 `token_sha256`、格式不符或空陣列，非法直接拋錯阻擋服務啟動（[`src/auth/production-credential-verifier.ts:28, 34, 110`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L28)）。

### 2.2 註冊呼叫鏈（Registration Call Chain）
- **實作位址**：[`src/http/registration-routes.ts:31-92`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L31-L92)、[`src/polls/repository.ts:1112-1135`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L1112-L1135)
- **畫面與路由**：
  - `GET /registration` 提供靜態頁面 [`public/registration.html:1-119`](file:///I:/Projects/WWW%20project/public/registration.html#L1-L119)，由前端腳本 [`public/frontend/registration-page.js:1-610`](file:///I:/Projects/WWW%20project/public/frontend/registration-page.js#L1-L610) 控制。
  - `POST /registration` 接收註冊請求。
- **流程與資料契約**：
  - **Origin 防護**：`assertRegistrationMutationOrigin` 檢查 `Origin` 必須在 `LOGIN_SESSION_ALLOWED_ORIGINS_JSON` 白名單（[`src/http/registration-routes.ts:38, 161-177`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L38)）。
  - **憑證檢驗**：由 `Authorization: Bearer <proof>` 解得 `user_id`，未帶憑證或無效回傳 `401 REGISTRATION_AUTH_REQUIRED`（[`src/http/registration-routes.ts:39-58`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L39-L58)）。
  - **欄位白名單**：Body JSON 僅限 3 屬性：`display_name` (1~80 字元)、`birth_year_month` (YYYY-MM)、`residential_region` (縣市代碼如 `TW-TPE`)（[`src/http/registration-routes.ts:23-27, 94-159`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L23-L27)）。
  - **前端 Trim 與不可見字元事實**：前端 [`public/frontend/registration-page.js:209`](file:///I:/Projects/WWW%20project/public/frontend/registration-page.js#L209) 已執行 `input.credential.trim()`。標準 `String.prototype.trim()` 雖會去除 Unicode 空白（含 `\uFEFF` ZWNBSP），但**未涵蓋非空白零寬字元（如 `\u200B` 零寬空格、`\u200C` ZWNJ、`\u200D` ZWJ、`\u2060` 詞連接符）或複製貼上時混入之非列印字元**。伺服器端標頭正則 `/^Bearer ([^\s]+)$/`（`production-credential-verifier.ts:91`）雖會拒絕含 `\s`（含 `\uFEFF`）之輸入，但 `\u200B` 等非空白零寬字元不會被正則阻擋，會直接進入 SHA-256 運算導致與預配 digest 不符而認證失敗。
  - **唯一性與持久化**：`findUserById(userId)` 檢查是否已註冊，已存在回傳 `409 REGISTRATION_CONFLICT`（[`src/http/registration-routes.ts:62-69`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L62-L69)）；未註冊者執行 `createRegisteredUser` 寫入 `users` 表，預設 `trust_level = 'official'`（[`src/polls/repository.ts:1112-1135`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L1112-L1135)）。
  - **邊界保證**：回傳 `201 { registered: true, login_required: true }`（[`src/http/registration-routes.ts:83-86`](file:///I:/Projects/WWW%20project/src/http/registration-routes.ts#L83-L86)）；**不自動發行 session、不發 Set-Cookie、不自動登入**，要求至登入頁完成明確登入。

### 2.3 登入與 Session 建立（Login & Session Issuance）
- **實作位址**：[`src/http/login-session-routes.ts:34-94`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L34-L94)、[`src/user-sessions/repository.ts:42-64`](file:///I:/Projects/WWW%20project/src/user-sessions/repository.ts#L42-L64)
- **畫面與路由**：
  - `GET /login` 提供靜態頁面 [`public/login.html:1-100`](file:///I:/Projects/WWW%20project/public/login.html#L1-L100)，由 [`public/frontend/login-page.js:1-405`](file:///I:/Projects/WWW%20project/public/frontend/login-page.js#L1-L405) 控制。
  - `POST /login/session` 接收登入請求。
- **流程與狀態寫入**：
  - 檢查 `Origin` 白名單（[`src/http/login-session-routes.ts:44, 160-177`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L44)）。
  - 前端 [`public/frontend/login-page.js:115`](file:///I:/Projects/WWW%20project/public/frontend/login-page.js#L115) 已在送出前執行 `credential.trim()` 去除首尾空白（同樣未涵蓋 `\u200B` 等非空白零寬字元）。
  - 讀取 `Authorization: Bearer <proof>` 由 `trustedCredentialVerifier` 解得 `user_id`；若使用者不存在或 `status !== 'active'`（未註冊或停權）回傳 `401 LOGIN_AUTH_REQUIRED`（[`src/http/login-session-routes.ts:45-64`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L45-L64)）。
  - 透過 32-byte CSPRNG 產生 43 字元 base64url token（[`src/http/login-session-routes.ts:68, 133-135`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L68)），計算 SHA-256 後寫入 `user_sessions` 表（TTL 12 小時 / 43200 秒）（[`src/http/login-session-routes.ts:73-81`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L73-L81)、[`src/user-sessions/repository.ts:42-64`](file:///I:/Projects/WWW%20project/src/user-sessions/repository.ts#L42-L64)）。
  - 回傳 `Set-Cookie: www_session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`（[`src/http/login-session-routes.ts:83-86, 137-146`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L83-L86)）及 JSON `201 { authenticated: true, expires_at }`。

### 2.4 請求身分解析兩路徑分開對照（Request Auth Resolution Paths）
[`src/auth/user-auth-resolver.ts:40-69`](file:///I:/Projects/WWW%20project/src/auth/user-auth-resolver.ts#L40-L69) 嚴格區分兩個身分認證解析路徑：

1. **路徑一：Bearer 預配憑證直通路徑（`resolveTrustedCredential`）**：
   - 觸發條件：請求標頭包含 `Authorization: Bearer <proof>`。
   - 解析鏈：`user-auth-resolver.ts:44-48` $\rightarrow$ `production-credential-verifier.ts:37-56`。
   - 驗證依據：**伺服器程序記憶體**中由 `USER_AUTH_CREDENTIALS_JSON` 載入之清單。
   - 關鍵行為：直接回傳 verifier 之 `user_id`，**不查詢資料庫 `user_sessions` 表，亦不查驗 `users.status`**。每請求查驗啟動時已載入記憶體之快照；修改環境變數必須重新啟動服務程序，無執行期動態重載機制。
2. **路徑二：Session Cookie 瀏覽器路徑（`resolveUserSession`）**：
   - 觸發條件：請求包含 `Cookie: www_session=<token>`（且無有效 Bearer）。
   - 解析鏈：`user-auth-resolver.ts:50-59` $\rightarrow$ `session-cookie.ts:11-32` $\rightarrow$ `user-sessions/repository.ts:66-83`。
   - 驗證依據：**PostgreSQL 資料庫** `user_sessions` JOIN `users`。
   - 檢核條件：查驗 `users.status === 'active'`、`user_sessions.revoked_at IS NULL`、`user_sessions.expires_at > now`；通過後滑動更新 `last_used_at`。
   - **關鍵隔離性**：Cookie 路徑**完全不讀取 `USER_AUTH_CREDENTIALS_JSON`**。在 production 模式下，兩路徑皆嚴格忽略並拒絕 `X-User-Id`（`:50-67`）。

### 2.5 撤銷三層架構現況對照（Three-Tier Revocation Architecture）

| 撤銷層級 | 機制與實作位址 | 影響範圍 | 關鍵特性與限制 |
|---|---|---|---|
| **第一層：單一 Session 撤銷** | `DELETE /login/session`<br>([`src/http/login-session-routes.ts:96-121`](file:///I:/Projects/WWW%20project/src/http/login-session-routes.ts#L96-L121)) | 僅撤銷當前呼叫者之單一 session | 於 `user_sessions` 標記 `revoked_at = now`，清空當前 Cookie（`Max-Age=0`）；其他裝置的 session 依然有效。 |
| **第二層：全部 Sessions 撤銷** | **完全未實作** | 無法一次性撤銷該 `user_id` 的所有 session | 無應用層依 `user_id` 批次撤銷 session 之 API 或方法；手動將 DB `users.status` 改為 `'suspended'` 可使該使用者之所有 Cookie session 失效（`resolveUserSession` 查驗 DB 拒絕），但僅在身分解析層（`user-auth-resolver`）不影響 Bearer 解析（下游 service / route 如 `castOfficialVote` 仍會另行檢查 `users.status === 'active'`，故不可泛稱停權後仍能執行所有業務）。 |
| **第三層：Bearer 預配憑證撤銷** | 編輯 `USER_AUTH_CREDENTIALS_JSON` 加 `revoked_at` 並重啟程序<br>([`src/auth/production-credential-verifier.ts:15, 48`](file:///I:/Projects/WWW%20project/src/auth/production-credential-verifier.ts#L15)) | 撤銷特定 Bearer 憑證換發 session 或直通之權限 | **改 env 重啟不自動撤銷既有 session**：由於路徑二（Cookie）只查資料庫 `user_sessions`，先前已發行的 Cookie 在 12 小時 TTL 內**依然有效通行**。 |

**跨路徑效應與隔離邊界總結**：
1. **Session 撤銷（單一或未來可能的全部）不影響 Bearer 直通**：因為 Bearer 路徑完全不讀取 `user_sessions` 表。
2. **資料庫停權僅於身分解析層影響 Cookie，不影響 Bearer 解析，但下游業務有部分狀態守護**：手動將 `users.status` 改為 `'suspended'` 會使 Cookie 路徑在 `resolveUserSession` 檢查時拒絕；Bearer 路徑（`user-auth-resolver.ts:44-48`）在解析層僅查記憶體快照回傳 `user_id`。下游部分業務 service 與 route 會檢查 `users.status === 'active'`（例如正式投票 `castOfficialVote`、登入換發 session、`/users/me`、檢舉 `submitPollReport`、Reference Answer）；但並非全部，`submitJuryJudgment` 與 `submitQualityFeedback` 目前未進行 `users.status` 檢查（屬殘餘 GAP）。因此停權使用者雖無法透過 Bearer 執行投票等核心業務，但不可泛稱停權能全面阻斷所有操作，亦不可泛稱停權依然能通行無阻。
3. **Bearer 撤銷僅能修改環境變數並重啟程序**：重啟後僅阻擋該憑證繼續以 Bearer 直通或登入換發新 Session，但**資料庫既有之活躍 `user_sessions` 不會自動失效**。

### 2.6 帳號復原現況（Account Recovery Gap）
- `src/` 程式庫中**完全不存在使用者帳號復原機制**（無密碼重設、無遺失憑證認領、無備用安全碼、無郵件/簡訊通道）。
- 若使用者遺失預配憑證明文，無法透過任何既有介面找回帳號。

### 2.7 邀請配置現況（Invitation Configuration Gap）
- 伺服器啟動完全依賴外部傳入之 `USER_AUTH_CREDENTIALS_JSON` 字串。
- 專案內無憑證批次產生腳本，亦無邀請發放對帳與狀態追蹤模型。

---

## 3. 現有能力可重現測試證據矩陣

依實際執行結果核對，絕不憑估：

```text
npx vitest run tests/auth/production-credential-verifier.test.ts tests/auth/user-auth-resolver.test.ts tests/http/login-session-routes.test.ts tests/http/registration-routes.test.ts tests/http/phase-95-registration-login-full-flow.test.ts
```

| 測試檔案與涵蓋範疇 | 實跑結果與退出碼 | 具體測試項目細節 |
|---|---|---|
| [`tests/auth/production-credential-verifier.test.ts`](file:///I:/Projects/WWW%20project/tests/auth/production-credential-verifier.test.ts) | **7 passed (exit 0)** | • Opaque Bearer digest 比對<br>• 過期、已撤銷、偽造憑證 fail-closed<br>• 拒絕 `X-User-Id` 與 `creator_session`<br>• 環境變數讀取、空/未設定 fail-closed<br>• JSON 格式錯誤、重複 digest 啟動防禦 |
| [`tests/auth/user-auth-resolver.test.ts`](file:///I:/Projects/WWW%20project/tests/auth/user-auth-resolver.test.ts) | **13 passed (exit 0)** | • Bearer 直通優先級<br>• Session Cookie 解析與滑動更新<br>• 過期／已撤銷 session 拒絕<br>• Production 模式拒絕 `X-User-Id`<br>• Test / Local 模式受控 Header 解析 |
| [`tests/http/login-session-routes.test.ts`](file:///I:/Projects/WWW%20project/tests/http/login-session-routes.test.ts) | **6 passed (exit 0)** | • 憑證成功登入發行 12h HttpOnly Cookie (201)<br>• 未註冊或停權帳號回傳 401<br>• 登出 `DELETE /login/session` 撤銷 session (204)<br>• Origin 白名單檢查與跨站阻斷 |
| [`tests/http/registration-routes.test.ts`](file:///I:/Projects/WWW%20project/tests/http/registration-routes.test.ts) | **7 passed (exit 0)** | • 合法 3 欄位註冊成功 (201，不發 session)<br>• 缺少憑證／無效憑證回傳 401<br>• 重複註冊回傳 409 CONFLICT<br>• 非白名單 Origin 回傳 403<br>• 敏感/額外欄位拒絕、格式校驗防護 |
| [`tests/http/phase-95-registration-login-full-flow.test.ts`](file:///I:/Projects/WWW%20project/tests/http/phase-95-registration-login-full-flow.test.ts) | **2 passed (exit 0)** | • 註冊 $\rightarrow$ 登入 $\rightarrow$ `/users/me` $\rightarrow$ 登出端到端串接<br>• 註冊不自動登入、登出清空狀態 |
| **合計** | **5 files / 35 passed (exit 0)** | 執行時間約 620ms，單元層級全數 GREEN |
| [`tests/integration/user-session-schema.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/user-session-schema.pg.test.ts)<br>[`tests/integration/registration-api.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/registration-api.pg.test.ts) | 測試本體：**未執行（BLOCKED）**<br>門禁前置檢查：**exit 1** | 門禁命令：`npx vitest run --config vitest.integration.ts tests/integration/user-session-schema.pg.test.ts tests/integration/registration-api.pg.test.ts`<br>輸出：`Integration tests require DATABASE_URL`（門禁前置檢查因環境無 `DATABASE_URL` 攔阻並以 exit 1 退出，測試本體未執行，不賦予測試本體 exit 碼，誠實維持未驗狀態） |

---

## 4. 邀請試營運缺口分級（發布門禁 vs 可選便利 vs 待決政策）

### 4.1 必需發布門禁（Must-Have Launch Gates for M5 Trial）
1. **伺服器環境組態校驗（Config Validation Gate）**：
   - 啟動時必須確保 `USER_AUTH_CREDENTIALS_JSON` 與 `LOGIN_SESSION_ALLOWED_ORIGINS_JSON` 格式正確無重複；若組態非法，必須**以明確錯誤拒絕啟動（Fail-Closed at startup）**，而非執行期靜默吞掉或未捕獲異常崩潰。
2. **營運安全操作手冊（Operator Runbook Gate）**：
   - 必須明訂正式預配憑證的保管、雜湊計算與分發程序，禁止將明文 token 寫入版本庫、日誌或未加密環境。（**注意：Operator Runbook 為必需交付門禁，其編寫與核准獨立於任何自動化工具候選提案**）。

### 4.2 可選便利工具（Optional Convenience Tooling，非架構必需）
1. **離線批次生成工具**：
   - 用於輔助快速產出合法 UUID、CSPRNG token 與 SHA-256 摘要（例如產出 CSV / JSON 候選方案）。此工具純屬**離線便利工具**，其存在**不代表已獲得授權生成或發放真實憑證**。
2. **發放與兌換漏斗報表**：
   - 比對「預配憑證數 vs 已建立之 `users` 數 vs 活躍 `user_sessions` 數」，屬於運維便利觀察指標，非上線阻擋門禁。

### 4.3 待決政策事項（Pending Policy Decisions）
1. **在線動態撤銷需求**：是否接受 M5 期間以「修改 env 並重啟程序（搭配手動標記資料庫）」作為撤銷應急手段，抑或必須在 M5 前開發在線即時撤銷端點。

---

## 5. 人類政策待決項目與風險分析（不設預設立場）

以下事項本質屬產品、法規與治理決策，工程代理不作預設推薦：

### 政策 1：憑證遺失處置政策（Credential Loss Handling）
- **待決選項**：
  - **選項 A（拋棄舊帳號，換發新憑證與新 `user_id`）**：
    - *完整性重大風險*：投票防重機制在資料庫層級依賴 `poll_vote_tokens` 資料表之 `(user_id, poll_id)` 唯一約束（`migrations/004_phase3_official_vote.sql:13`），該約束僅保證同帳號在同一問卷且 token 保留範圍內不重複投正式票，並不等同於自然人物理唯一。若同一自然人獲發新 `user_id`，**即可持新帳號在同一個問卷再次投下正式票，繞過帳號防重機制**，對一人一票原則構成破壞；且原帳號之陪審資格與紀錄斷裂。
  - **選項 B（綁定原 `user_id` 換發新憑證）**：
    - *風險與代價*：能維護同帳號防重與紀錄累積；但**復原核實條件、標準與途徑目前完全未定案，仍待人類治理決策者正式批准**。若無可靠強認證，人工換發將存在嚴重的帳號冒領與社交工程盜用風險。

### 政策 2：受邀者身分與聯絡管道政策（Identity & Contact Channel Policy）
- **待決選項**：
  - **選項 A（純不記名憑證代碼）**：
    - *事實釐清*：**不記名 token 不等於零 PII**。註冊流程已收集 `display_name`、`birth_year_month`、`residential_region`，這些欄位本身即屬個人資料（PII）。
    - *限制*：無法防止受邀者轉移、借用或贈與代碼給他人。
  - **選項 B（關聯外部聯絡管道，如 Email / 手機）**：
    - *合規性釐清*：將聯絡管道與 `user_id` 關聯**不必然違反選項聯結禁令（Raw Option Linkage Ban）**。選項聯結禁令禁止的是耐久關聯「user/identity ↔ poll option」；但聯絡管道會擴大使用者資料面，需額外設計存取控管。
    - *安全限制*：聯絡管道**並不能保證防止帳號轉移**（受邀者仍可轉交信箱、轉發驗證碼或共用帳號）。

### 政策 3：試營運結束資料處置政策（Post-Trial Data Retention / Reset Policy）
- **待決選項**：
  - **選項 A（資料庫重置，但嚴格排除治理審計表）**：
    - *消除測試污點*：清除試營運期間的測試問卷與非正式投票。
    - *重大治理審計與法規風險*：若採「全庫 TRUNCATE」會一併清空依據 `AGENTS.md` §11 要求長期保留供 Phase 2 審計與勾結偵測之 `admin_decision_logs`（`migrations/007_phase6b_admin_correction_foundation.sql:59-81`）以及依自身稽核保留需求建立之 `abuse_audit_events`（`migrations/013_phase317_production_abuse_controls_foundation.sql:26`），直接破壞治理決策不可篡改與長期稽核要求。
    - *修正與限縮方向*：若未來採行重置，必須限縮為「測試業務資料重置（如 polls、votes、reports）」，且**嚴格排除治理決策日誌與濫用稽核資料表**，絕不可採無差別全庫清空。
  - **選項 B（保留歷史封存）**：
    - *優點*：保留參與歷史／陪審與回饋紀錄（注意：`trust_level` 係由 profile 派生，非數值累積），維持參與連續性。
    - *缺點*：測試期間的不成熟問卷與數據將進入正式歷史。

### 政策 4：全面開放（M6）自助註冊與反女巫架構（Open Registration Anti-Sybil Architecture）
- 未來全面開放時取代手動預配憑證的長遠機制（如 TW FIDO / Passkeys / 簡訊驗證等），試營運期間保持關閉，不提前做過早架構探索。

---

## 6. 阻塞與未驗證範圍（Blockers & Unverified Scope）

1. **PostgreSQL 整合測試阻塞**：[`tests/integration/user-session-schema.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/user-session-schema.pg.test.ts) 與 [`tests/integration/registration-api.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/registration-api.pg.test.ts) 執行整合門禁命令 `npx vitest run --config vitest.integration.ts tests/integration/user-session-schema.pg.test.ts tests/integration/registration-api.pg.test.ts` 於缺少 `DATABASE_URL` 時門禁以 exit 1 退出，測試本體未執行，維持 **BLOCKED（測試本體未執行）**。
2. **實機瀏覽器與 Cookie 屬性未驗證**：`SameSite=Lax; Secure` Cookie 在跨網域、HTTPS 反向代理環境下之行為，尚未於真實桌面／行動端瀏覽器實測。
3. **Session 容量膨脹防護未驗證**：`user_sessions` 無背景定期排程清理過期資料，高負載下資料表容量維護需待運維驗證。

---

## 7. 後續最小工程票建議（唯一一張候選提案）

### 【票號建議】`WWW-F11-B：邀請試營運憑證生成工具候選方案與運維 Runbook`
- **目的**：提供安全、離線、不進版控的輔助腳本與運維指引，作為 M5 憑證配置的候選方案（**本提案不代表已獲授權生成或發放真實憑證；Runbook 編寫獨立於生成工具**）。
- **檔案白名單**：
  - 離線輔助腳本：`scripts/generate-invitations.mjs`
  - 腳本單元測試：`tests/scripts/generate-invitations.test.ts`
  - 運維手冊：`docs/operator-invitation-runbook.md`
  - 嚴格禁止修改：`src/` 產品代碼、`public/`、`migrations/`、既有測試與既有文件。
- **具體功能**：
  1. 離線產出符合 `USER_AUTH_CREDENTIALS_JSON` 規格之資料（`UUID` + 32-byte CSPRNG token + SHA-256 + `expires_at`）。
  2. 明文 token 與伺服器組態嚴格分離輸出，終端遮罩，且內建禁止寫入 Git 追蹤路徑之防呆。
- **邊界維護**：產品程式碼 0 修改，維持 Scoped 8/12。

---

## 8. 交付自查與紀律聲明

1. **修改檔案**：僅更新本檔案 [`docs/launch-f11-assessment.md`](file:///I:/Projects/WWW%20project/docs/launch-f11-assessment.md)。
2. **資料表與 API 變更**：無新增或變更任何資料表；無新增或變更任何 API。
3. **隱私與完整性自查**：
   - 經檢查，本報告未輸出任何真實金鑰、憑證明文或機密；
   - 嚴格維持 Raw Option Linkage Ban，無選項與身分之耐久關聯。
4. **日誌／指標／APM／錯誤 Payload 自查聲明**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
5. **Git 與發布狀態**：未執行任何 `git commit`、`git push` 或部署；不自行派發下一張票，完成後交由 OpenCode `w6:p6` 唯讀複核，再合併呈報 Codex `w6:p2`。
