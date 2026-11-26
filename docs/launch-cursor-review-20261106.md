# WWW-F04 Cursor 獨立複查（2026-11-06）

## 現況：有界 PASS

`WWW-F04-IMPL-R2-20261106` 在已核對的範圍內通過。這不是全套綠燈，也不是發布許可。R1 RED 與第一次 timeout harness 失敗保留在文末，不拿來否定這次有界結論。

19 檔與 `I:/WinTemp/www-f04-r1-20261106/producer/file-hashes-r2.txt` 一致：`HASH_OK=19`，`HASH_MISMATCH=0`。其中 `suspended-correction-service.ts` 與修改前 hash 相同，實際改動 18 檔。方案 A：持久 `spread_score_at_submit = 100` 就是內部 `high_spread`，具名 `isHighSpread`，沒有另存字串或欄位。

隔離庫是容器 `www-f04-r1-20261106-pg`，ID `9245f445e062ab2aae6873118f891e06a0db468eb85b4b730831e55dd15f0735`，`127.0.0.1:55436`，卷 `www-f04-r1-20261106-pgdata`，資料庫 `www_test`。本輪 inspect exit 0：`vote_count` 為 `bigint NOT NULL`，NULL 列 0，`pg_stat_activity` 除檢查自身外 0 列。庫內剩 1 列已知問卷 `PG HTTP Original Title`／`active`，來自先前 `admin-correction-http.pg.test.ts`，沒有 NULL counter。沒有操作 5432、5433、55432。未開 F07，未 commit、push、deploy。

## AGENTS.md §20

1. 修改檔案：本複查只寫這份文件與 `I:/WinTemp/www-f04-r1-20261106/reviewer/`。產品與測試維持 R2 凍結，本輪沒有改它們。
2. 新增或修改資料表：無。沒有 `high_spread` 欄，沒有新 migration。
3. 新增或修改 API：無。管理員與公開 JSON 沒有新增分數字段。
4. 隱私與完整性：分數只讀該 `poll_id` 的 `vote_count` 合計。`POLL_COUNTER_SUM_SQL` 不選 `option_id`、`option_text`、`user_id` 或 token。`requires_dual_admin` 維持 true。`option_text` shape 在過期 `COMMIT` 之前。7 日過期提交在問卷資格之前。高分不阻擋已雙審的停權校正。
5. 日誌／metrics／APM／錯誤 payload 自查：F04 白名單產品檔沒有新增 `console`、logger、metrics 或 `option_id` 輸出。受控錯誤只回 `CORRECTION_SCORE_UNAVAILABLE`。

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：

| 命令 | 退出碼 | 結果 |
|---|---|---|
| `npm run typecheck` | 0 | 通過。本輪不重跑 |
| `npm run build` | 0 | 本輪獨立執行，`tsc -p tsconfig.json` |
| targeted unit／HTTP 11 檔 | 0 | 112 passed。本輪不重跑 |
| 四個 PG 檔 | 0 | 22 passed，只打 `127.0.0.1:55436`。本輪不重跑 |
| NULL 探針 | 0 | 三條皆 `CORRECTION_SCORE_UNAVAILABLE`，無副作用 |
| timeout 負控制 | 0 | `SELECT 1` 與 `BEGIN`／`ROLLBACK`，20ms |
| timeout 三條探針 | 0 | 165ms。受控 `pg_sleep(0.05)` 加 `statement_timeout 20ms`，不是負載逾時 |
| TEMP payload | 0 | 見下，48ms |

targeted 11 檔是 `correction-apply-service`、`suspended-correction-service`、option-text 兩檔、雙審三檔、`admin-correction-routes`、`g5-governance-event-routes`、`feed-routes`、`result-routes`。沒有跑全套。

Payload 命令：`npx vitest run --config I:/WinTemp/www-f04-r1-20261106/reviewer/vitest.payload.config.ts`，exit 0。條件是 in-memory 官方票合計 250，內部列 `spread_score_at_submit = 100`，`isHighSpread` 為 true。實際回應沒有 `spread_score`、`high_spread` 或 `spreadScore` 鍵或字串：

| 路由 | 狀態 | 命中 |
|---|---|---|
| `POST /admin/correction-requests` | 201 | 無 |
| `GET /admin/correction-requests/:id/review-context` | 200 | 無 |
| `GET /admin/correction-requests/:id/audit-record` | 200 | 無 |
| `GET /polls/feed` | 200 | 無 |
| `GET /polls/:id/results`（收集中） | 200 | 無 |
| `GET /polls/:id/governance-events` | 200 | 無 |
| `POST /admin/suspended-correction-requests/:id/apply` | 200 | 無 |
| 套用後 `GET /polls/:id/governance-events` | 200 | 無 |
| `GET /governance-events` | 200 | 無 |
| 停權期間 `GET /polls/feed` | 200 | 無 |
| 停權期間 `GET /polls/:id/results` | 404 | 無 |

這是實際 JSON 掃描，不是只引用 feed／result 舊 regex 或 G5 `DENIED_KEYS`。那些舊條件仍不含這兩個名字。

7. 剩餘限制：有界 PASS 只覆蓋上表。未跑全庫 630 檔。公開 feed／result 的舊 regex 本身仍不足，本輪只補了列出的路由。停權問卷的 results 是 404，錯誤本文沒有分數字段，沒有另造公開結果頁。第一次 timeout harness 失敗不計入產品通過。庫內那 1 列 `PG HTTP Original Title` 是先前 PG HTTP 測試留下的已知列。正式 HTTPS、代理、備份、真機與發布門禁都不在本票。
8. 沒有 commit，沒有 push，沒有 deploy。

## 歷史：R1 REVIEW_RED 與第一次 harness 失敗

R1 RED 已由總監接受並以同一 19 檔 R2 收掉：鎖後 INSERT 自等、跨窗未觀測就推時鐘、NULL 案例名實不符、7 日提交曾在資格檢查之前。細節在 `I:/WinTemp/www-f04-r1-20261106/reviewer/review-red-pg-tests.md`。R1 hash 在 `producer/file-hashes.txt`。

第一次 statement-timeout harness `TIMEOUT_VITEST_EXIT=1`，60.48s。原因是 TEMP 把 `pool.connect` 改成 async，`Pool.query` 的 callback 路徑拿到 void，而且 `client.query` 丟掉 callback。那次不是產品 RED，也不否定 PG 22 與 targeted 112。重寫後的負控制與三條探針才是逾時分支的證據。紀錄在 `reviewer/statement-timeout-harness.md`。
