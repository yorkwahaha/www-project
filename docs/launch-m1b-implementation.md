# WWW-M1B 實作交付（F10）

日期：2026-10-29。Writer：Grok。M1A 已由 AGY 判定 PASS_SCOPED。本批未執行測試、未碰資料庫、未 commit／push／deploy。

## 方案與高風險

連線等待只加在 pool 的 `connectionTimeoutMillis`。不加全域 `statement_timeout` 或 `query_timeout`，避免切短正式投票查詢。Readiness 的 2 秒只包住自己的 `SELECT 1`。

`SIGTERM`／`SIGINT` 只在 `src/index.ts` 直接啟動時註冊。測試匯入不會掛信號。關機只對這個 server 呼叫 `close()`，逾時才 `closeAllConnections()`，然後 `closePool()`。不用 kill，也不結束其他 node 行程。`process.exit` 只出現在這個信號處理裡。

`GET /health` 仍回 `getHealthStatus()`。`GET /health/ready` 是新的 readiness。失敗固定 503 `{ status: 'unavailable' }`，不回傳錯誤物件、SQL、參數或連線字串。沒有傳探針的測試 server 回 503，不開 pool。

`src/http/server.ts` 只加了選項與探針分支。G6 路由沒有改。`src/milestone.ts` 沒有改。`closePool()` 仍把單例清成 null；`lifecycle-scheduler` 的呼叫方式不用改。driver 失敗不再往外丟，避免連線字串進入日誌。

逾時預設與理由：

- `WWW_PG_CONNECTION_TIMEOUT_MS` 預設 5000。node-pg 預設 0 會無限等連線。
- `WWW_PG_READY_TIMEOUT_MS` 預設 2000。只限制探針。
- `WWW_SHUTDOWN_DRAIN_MS` 預設 10000。讓進行中的請求結束，但不會無限排空。

非整數或小於等於 0 的值回到預設。

## 已修改

- `src/db/client.ts`
- `src/app.ts`
- `src/index.ts`
- `src/http/server.ts`
- `tests/http/health-ready.test.ts`
- `tests/http/http-shutdown.test.ts`
- `tests/backend/pg-client-bounds.test.ts`
- `docs/launch-m1b-implementation.md`

## 已測試

Grok 沒有執行測試。下列命令交給 AGY。不要對正式資料庫執行，也不要對測試行程送 `SIGTERM`。

```text
npx vitest run tests/http/health-ready.test.ts tests/http/http-shutdown.test.ts tests/backend/pg-client-bounds.test.ts tests/http/poll-routes.test.ts
```

`poll-routes` 只為確認既有 `GET /health` 仍是 200 與里程碑 JSON。

## 1. 修改檔案

見上面「已修改」。未改投票服務、交易、TTL、shard、auth、ranking、admin、jury、migrations、package／lock、歷史 Phase 文件、主 Roadmap、`milestone.ts`。

## 2. 資料表

沒有新增或修改。

## 3. API

新增 `GET /health/ready`。成功 200 `{ status: 'ready' }`。失敗或未設定探針 503 `{ status: 'unavailable' }`。`GET /health` 契約不變。

## 4. 隱私與完整性

探針失敗不回傳資料庫錯誤。pool 的 error 只寫固定句子 `database pool error`。投票交易順序、token 與 shard 沒有動。關機釋放的是既有 pool，不寫選項。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

本輪沒有跑。建議命令見「已測試」。關機測試呼叫 `drainHttpServer`，不送進程信號。

## 7. 剩餘風險

- 沒有用真實 PostgreSQL 證明連線逾時與 readiness。那是隔離環境的事，本批不連庫。
- 排空逾時會關掉這個 server 上尚未結束的請求。投票交易本身的鎖定與順序沒有改。
- `closePool()` 吞掉 driver 失敗。排程器不再看到該例外，也不會把連線字串印出來。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4 的驗證要求

請依 WWW-M1B 驗證 `docs/launch-m1b-implementation.md`。不要改產品程式，不要跑全庫、瀏覽器或正式資料庫，不要對 node 行程下 kill。通過只回驗證證據，不要宣告上架通過，也不要開 M2。
