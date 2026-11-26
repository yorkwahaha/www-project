# WWW-M1B 獨立驗證報告 (F10)

日期：2026-10-29\
驗證者：Herdr 營運／部署主責 AGY (w5:p4)\
實作者：Grok (w5:p2)\
審議調度：Codex (w5:p1)\
結論：**PASS_SCOPED**（本批範圍驗證通過；不代表全系統可上架，不擅開 M2）

---

## 1. 驗證範圍與邊界查核 (Scope Guard)

### 1.1 變更檔案清單核對
比對 `git status` 與 `git diff`，確認 Grok (w5:p2) 本批修改嚴格限縮於 F10 授權清單內：
* `src/db/client.ts`
* `src/app.ts`
* `src/index.ts`
* `src/http/server.ts`
* `tests/http/health-ready.test.ts`
* `tests/http/http-shutdown.test.ts`
* `tests/backend/pg-client-bounds.test.ts`
* `docs/launch-m1b-implementation.md`

### 1.2 敏感邊界與工作樹防護 (Invariants Check)
* **未修改核心業務模組**：確認未修改 `src/auth/*`、`src/admin/*`、投票服務與交易 (`src/polls/service.ts`, `src/polls/repository.ts`)、`migrations/*`。
* **未修改 G6 審理**：確認未動及使用者原有的 G6 陪審 dirty tree（`017_g6_poll_jury.sql`、`jury.ts`、`poll-jury.js`、`poll-jury-routes.ts` 等）。
* **先前 M1A 成果完整保留**：確認 `scripts/migrate.mjs` 退出碼防護與 `src/logging/{safe-diagnostic,scrubber}.ts` 脫敏防護未受破壞。

---

## 2. 核心驗收項目與實測結果

### 2.1 連線逾時與連線池錯誤防護 (Connection Bounds & Pool Error)
* **逾時預設與防呆**：
  - `readPgConnectionTimeoutMs()` 預設 5,000ms（防止 node-pg 預設 0 之無限掛起）。
  - 非正整數或小於等於 0 之環境變數（如 `'0'`, `'-1'`, `'1.5'`）自動退回安全預設 5,000ms。
  - `readPgReadyTimeoutMs()` 預設 2,000ms，僅約束探針自身的 `SELECT 1`，絕不干擾長交易或投票查詢。
* **連線池錯誤日誌去敏**：
  - `pool.on('error')` 觸發時，僅輸出固定字串 `database pool error`。
  - 實測確認 driver 原始錯誤物件、SQL 語法、連線帳密字串（如 `postgres://...`）完全被攔截，不洩漏至 stderr。

### 2.2 探針分工：Liveness 與 Readiness 分立
* **`GET /health` 存活探針 (Liveness)**：
  - 契約維持原狀，回傳 200 與靜態里程碑 JSON `{ status: 'ok', milestone: 'phase-0-5b' }`。
* **`GET /health/ready` 就緒探針 (Readiness)**：
  - 探針成功：回傳 200 `{ status: 'ready' }`。
  - 探針失敗／資料庫拋錯／連線超時：固定回傳 503 `{ status: 'unavailable' }`。
  - 實測拋出包含敏感密碼與內部 SQL 之錯誤時，回傳之 503 JSON 與原始輸出完全不含密碼、SQL 或連線字串。
  - 未注入 `checkReady` 之測試伺服器預設回傳 503，不發起連線池連線。

### 2.3 優雅關機與排空 (Graceful Drain & Shutdown)
* **排空等待預設**：
  - `readShutdownDrainMs()` 預設 10,000ms，非正整數回退預設值。
* **排空流程安全**：
  - `drainHttpServer()` 先呼叫 `server.close()` 停止接收新連線，排空進行中請求；若超時則呼叫 `server.closeAllConnections()` 僅釋放該伺服器連線。
  - 最終安全釋放連線池 `closePool()`，吞掉 driver 關閉時的可能例外，防止印出連線字串。
  - **無殺進程行為**：完全不使用 `kill` 或終止其他 Node 進程。
* **信號隔離性**：
  - `installGracefulShutdown` 僅在 `isDirectRun`（以 entrypoint 直接啟動）時掛載 `SIGTERM` / `SIGINT`；模組匯入及單元測試不會被信號攔截。

---

## 3. 測試執行紀錄

| 驗證項目 | 執行命令 | 實測結果 | 耗時 |
|---|---|---|---|
| **TypeScript 型別檢查** | `npm run typecheck` | **PASS** (Exit 0) | 1.8s |
| **產物構建檢查** | `npm run build` | **PASS** (Exit 0) | 1.9s |
| **M1B 專屬 Vitest 測試套件** | `npx vitest run tests/http/health-ready.test.ts tests/http/http-shutdown.test.ts tests/backend/pg-client-bounds.test.ts tests/http/poll-routes.test.ts` | **PASS** (Exit 0)<br>4 個檔案，**17 個測試全數通過** | 723ms |
| **Git 空白與衝突檢查** | `git diff --check` | **PASS** (Exit 0) | 0.2s |

---

## 4. 隱私與安全自查聲明

1. **修改檔案**：僅新增本驗證報告 `docs/launch-m1b-validation.md`。
2. **資料庫與 API**：未修改資料表；僅新增一個無狀態、無身分的 `/health/ready` 探針端點。
3. **隱私與日誌自查**：
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
4. **維運原則守護**：本批未啟動正式 DB，未跑破壞性 smoke 腳本，未送 process kill 信號，未進行 commit/push/deploy。

---

## 5. 未測界線與限制 (Unverified Boundaries)

1. **真實資料庫斷線測試**：本批次為單元隔離測試（以 Promise、mock 與 in-memory server 模擬），未實際對真實 PostgreSQL 實體拔線或停止共有 DB。
2. **實體 PG 整合演練**：真實網路環境下的連線池等待、負載均衡器 readiness 導流與連線排空，需留待 M4 隔離 Staging 環境進行端到端演練。
3. **發布聲明**：本驗證僅代表 M1B 批次合格，不代表全站具備上架資格，亦不代表授權展開 M2。

---

## 6. 最終判定

**判定：PASS_SCOPED**
已完成 M1B 獨立驗證並記錄存證，依指令提報 Codex (w5:p1) 主持，等待後續調度。
