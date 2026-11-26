# WWW-M1A 實作交付（F08／F09）

日期：2026-10-29。Writer：Grok。驗證請交 w5:p4（AGY）。本輪未執行測試、未碰資料庫、未 commit／push／deploy。

## 方案與可能破壞

1. `scripts/migrate.mjs` 的 apply 在沒有 `DATABASE_URL` 時改為 exit 1，並在任何 SQL 之前停止。`--check` 仍不連資料庫，訊息寫明只做檔案驗證、SQL 沒有套用。
2. `src/logging/safe-diagnostic.ts` 預設不把診斷留在記憶體。`APP_ENV=production` 一律不收集。沒有 stdout、新 logger 或 APM。既有 Vitest 會自動打開測試觀測，避免改到允許清單外的路由測試；也可用 `enableDiagnosticCaptureForTests`／`disableDiagnosticCaptureForTests` 明確開關。
3. `src/logging/scrubber.ts` 增加 `option_index` 與 `selected_option`。沒有改 vote-by-index，該路由仍不記錄 body。

可能破壞：非 Vitest 行程若以前依賴記憶體 sink 會變成空集合。`APP_ENV=production` 時即使在 Vitest 也不收集。正式行程若同時設了 `VITEST=true` 且 `APP_ENV` 不是 `production`，sink 會再累積；上架必須把 `APP_ENV` 設為 `production`。

## 相對基線

基線是實作前的工作樹，不是乾淨 HEAD。`safe-diagnostic.ts` 已有使用者的 G6 dirty：`JuryDiagnosticInput` 與 `recordJuryDiagnostic`。這次只改收集開關，該函式本體未改。

- apply 缺 URL：由 exit 0 改為 exit 1。
- `--check` 成功訊息改為 validated，並聲明 SQL was not applied。
- 診斷陣列不再無條件 push。
- 洗白鍵補上選擇欄位。缺鍵原本不是已洩漏；vote-by-index 仍不寫 body。

## 1. 修改檔案

- `scripts/migrate.mjs`
- `src/logging/safe-diagnostic.ts`
- `src/logging/scrubber.ts`
- `tests/logging/scrubber.test.ts`
- `tests/logging/safe-diagnostic.test.ts`
- `tests/logging/migrate-apply-without-database-url.test.ts`
- `docs/launch-m1a-implementation.md`

未改 G6／017、投票服務與交易、admin、auth、server、package／lock、歷史 Phase 文件、主 Roadmap。

## 2. 資料表

沒有新增或修改。

## 3. API

沒有新增或修改。診斷函式多了三個 test-only 開關，沒有新的 HTTP 路由。

## 4. 隱私與完整性

正式環境不再把診斷留在無界記憶體。選擇欄位 `option_index` 與 `selected_option` 會從結構化 payload 移除。禁止鍵仍會在寫入前丟錯，不會改寫到 stdout。投票交易、token、shard、TTL 都沒有動。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

這次沒有新增輸出管道。生產收集是關閉的。既有 `migrate.mjs` 套用失敗時仍會 `console.error('migrate failed:', err)`；那不是本批 F09 的缺 URL 路徑。缺 URL 路徑只印固定句子，不含連線字串。

## 6. 測試或驗證

Grok 沒有執行測試、瀏覽器或資料庫。建議 AGY 只跑：

```text
npm run migrate:check
node scripts/migrate.mjs
npx vitest run tests/logging/scrubber.test.ts tests/logging/safe-diagnostic.test.ts tests/logging/migrate-apply-without-database-url.test.ts
```

第二個命令必須在沒有 `DATABASE_URL` 的環境執行，預期 exit 1。不要對正式資料庫執行 apply。

## 7. 剩餘風險

- Vitest 相容開關依賴 `VITEST=true`。正式環境必須是 `APP_ENV=production`。
- F10 的連線 timeout、drain、readiness 不在本批。
- migrate 其他失敗路徑仍可能印出 PG error 物件。本批沒有改那條 catch。
- 隔離資料庫的全新安裝、升級、重跑不在本批，也不由 Grok 執行。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4 的驗證要求

請依 WWW-M1A 驗證，不要改產品程式。範圍只限本交付列出的檔案與下列命令。不要跑全庫、瀏覽器或正式資料庫。不要套用 migration 到任何真實庫。

驗收：

1. 沒有 `DATABASE_URL` 時，`node scripts/migrate.mjs` exit code 是 1，輸出含 `before any SQL execution`，且沒有 `migrate: applied `。
2. `npm run migrate:check` exit code 是 0，輸出含 `validated; SQL was not applied`，且沒有 `migrate: applied `。
3. `APP_ENV=production` 時診斷不進記憶體、也不寫 console。測試捕獲關閉時同樣不累積。
4. `option_index` 與 `selected_option` 會被洗掉。帶 `option_index` 的未洗白 payload 會被拒絕且不留紀錄。
5. `recordJuryDiagnostic` 仍在，G6 檔案沒有被本批修改。
6. vote-by-index 路由沒有被改成記錄 body。

若失敗，把命令、exit code 與失敗斷言退回 Grok。通過則只回驗證證據，不要宣告上架通過。
