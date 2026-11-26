# WWW-M1A 獨立驗證報告 (F08／F09)

日期：2026-10-29\
驗證者：Herdr 營運／部署主責 AGY (w5:p4)\
實作者：Grok (w5:p2)\
審議調度：Codex (w5:p1)\
結論：**PASS_SCOPED**（本批範圍驗證通過；不代表全系統可上架）

---

## 1. 驗證範圍與工作樹保護審查

### 1.1 變更範圍核對 (Scope Guard)
比對 `git status` 與 `git diff`，Grok (w5:p2) 本批修改嚴格限制在授權清單內：
* `scripts/migrate.mjs`
* `src/logging/safe-diagnostic.ts`
* `src/logging/scrubber.ts`
* `tests/logging/safe-diagnostic.test.ts`
* `tests/logging/scrubber.test.ts`
* `tests/logging/migrate-apply-without-database-url.test.ts`
* `docs/launch-m1a-implementation.md`

無未授權代碼、路由、資料庫表或設定檔變更。

### 1.2 使用者工作樹保護 (Dirty Tree Invariant)
* 確認既有未追蹤檔案（`migrations/017_g6_poll_jury.sql`、`src/polls/jury.ts`、`public/frontend/poll-jury.js`、`src/http/poll-jury-routes.ts` 及相關測試等 9 檔）完全保留，無覆寫。
* 確認既有 21 個已修改檔案未受非預期干擾。

---

## 2. 核心驗收項目與實測結果

### 2.1 F09：`scripts/migrate.mjs` 缺失 `DATABASE_URL` 退出碼驗證
* **測試命令 1（無 `DATABASE_URL` 執行 apply）**：
  ```bash
  node scripts/migrate.mjs
  ```
  * **Exit Code**：`1`（預期為非零，驗證通過）
  * **Stderr 輸出**：`migrate: DATABASE_URL is not set; apply stopped before any SQL execution`
  * **SQL 套用檢查**：未發起任何資料庫連線，無 `migrate: applied` 輸出。
* **測試命令 2（`--check` 無 DB 模式）**：
  ```bash
  node scripts/migrate.mjs --check
  ```
  * **Exit Code**：`0`（驗證通過）
  * **Stdout 輸出**：`migrate: 17 migration file(s) validated; SQL was not applied`
  * **行為確認**：僅依序讀取驗證 17 份 SQL 檔案結構，不連線資料庫，並清楚聲明未套用 SQL。

### 2.2 F08：生產環境 `diagnosticSink` 記憶體洩漏防護
* **實測環境矩陣組合（`APP_ENV` / `VITEST` 交叉驗證）**：
  1. `APP_ENV=production, VITEST=undefined`：呼叫 `emitSafeDiagnostic()` 後記錄數為 `0`（通過）。
  2. `APP_ENV=production, VITEST=true`：記錄數為 `0`，生產環境嚴格優先禁用（通過）。
  3. `APP_ENV=undefined, VITEST=undefined`（伺服器常態預設）：記錄數為 `0`（通過）。
  4. `APP_ENV=development, VITEST=undefined`：記錄數為 `0`（通過）。
  5. `APP_ENV=production` 下強制呼叫 `enableDiagnosticCaptureForTests()`：記錄數仍為 `0`，防範測試方法誤於生產啟用（通過）。
  6. `APP_ENV=undefined, VITEST=true`（正常 Vitest 單元測試運行時）：記錄數為 `1`，單元測試觀測能力完整保留（通過）。
* **Stdout / 外部 Logger 檢查**：
  * 確認 `emitSafeDiagnostic` 內部完全無 `process.stdout.write`、`console.log`，未銜接未脫敏之外部 APM 或 Logger。

### 2.3 F08：`scrubber.ts` 選擇欄位防禦擴充
* **防護鍵檢查**：
  * `SCRUB_FIELD_KEYS` 已補齊 `'option_index'` 與 `'selected_option'`。
* **脫敏邏輯驗證**：
  * 頂層鍵：`{ option_index: 0 }` 被徹底移除。
  * 陣列結構：`{ items: [{ option_index: 1 }] }` 內部選項欄位被深度過濾移除。
  * 請求 Body：`{ body: { option_index: 2 } }` 深度遮蔽為 `[redacted]`。
  * `payloadContainsForbiddenKey({ option_index: 0 })` 正確回傳 `true`，嚴格阻絕未脫敏資料通過檢查。

### 2.4 G6 陪審診斷保留驗證
* 檢驗 `recordJuryDiagnostic` 完整存在於 `src/logging/safe-diagnostic.ts`。
* 輸出格式為 `{"route":"poll-jury","poll_id":"...","user_id":"...","phase":"..."}`，未夾帶案件理由原文或裁決選項。

---

## 3. 測試執行紀錄與回歸比對

| 測試範圍 | 執行命令 | 結果 | 備註 |
|---|---|---|---|
| **TypeScript 型別檢查** | `npm run typecheck` | **PASS** (Exit 0) | 無編譯型別錯誤 |
| **產物構建檢查** | `npm run build` | **PASS** (Exit 0) | 順利產生 `dist/` |
| **M1A 直接相關測試** | `npx vitest run tests/logging/` | **PASS** (Exit 0) | 3 個測試檔案，12 個測試全數 PASS (78ms) |
| **投票與參考答案核心防護** | `npx vitest run tests/http/official-vote-hardening.test.ts tests/http/reference-answer-hardening.test.ts tests/http/vote-by-index.test.ts` | **PASS** (Exit 0) | 3 個測試檔案，16 個測試全數 PASS (146ms) |
| **部署 Checkpoint 靜態防護** | `npx vitest run tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts` | **PASS** (Exit 0) | 3 個測試檔案，10 個測試全數 PASS (18ms) |
| **Git 格式與空白檢查** | `git diff --check` | **PASS** (Exit 0) | 無語法衝突標記或多餘空白 |

### 3.1 既有失敗與本批回歸分離紀錄
* 執行 `tests/http/g3-poll-report-routes.test.ts` 與 `tests/http/g6-poll-jury-routes.test.ts` 時發現失敗（`closes_at must be in the future when publishing`）。
* **獨立查核判定**：該失敗係因 2026 年 8 月撰寫之 G3/G6 測試中硬編碼了固定日期 `2026-08-23`，當前系統日期 (`2026-10-29`) 已超過其 `closesAt`，觸發 `validateCreatePollInput` 的歷史時效性拒絕。
* **結論**：此屬使用者 dirty tree 中 G6 尚未收斂的既有測試缺陷，**非本批 M1A 變更所引起之回歸**。

---

## 4. 隱私與安全自查聲明

1. **修改檔案**：僅新增本驗證報告 `docs/launch-m1a-validation.md`。
2. **資料庫與 API**：未更動任何資料表結構，未增加任何 HTTP 路由。
3. **隱私與日誌自查**：
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
4. **維運原則守護**：本批未啟動正式 DB，未跑破壞性 `TRUNCATE` smoke 腳本，未進行 commit/push/deploy。

---

## 5. 未測界線與限制 (Unverified Boundaries)

1. **真實資料庫執行**：本批不涉及 DB 遷移套用，未對實體 PostgreSQL 執行 `scripts/migrate.mjs`。
2. **F10 範疇**：資料庫連線超時、連線池錯誤監聽（`pool.on('error')`）、伺服器優雅關機（drain）與 `/health/ready` 探針未在本批實作，依 Roadmap 遞延至 M1B 驗證。
3. **上架聲明**：本驗證僅代表 M1A 批次合格，不代表全站具備上線或發布資格。

---

## 6. 最終判定

**判定：PASS_SCOPED**
已授權 Grok (w5:p2) 啟動下一階段 WWW-M1B (F10) 實作。
