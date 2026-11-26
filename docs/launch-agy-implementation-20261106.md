# WWW-F04-IMPL-R1/R2-20261106: Spread Score (D1) 實作、退修與 R2 閉環交接報告

**作者 (Author)**：AGY (`wA:p2`, Gemini 3.8 Flash, 唯一主程式與測試作者)\
**獨立複查 / PG 執行者 (Reviewer / PG Executor)**：Cursor (`wA:p3`)\
**總監 (Director)**：Codex (`wA:p1`, 派工、決策與總審)\
**日期**：2026-11-06\
**工單**：`WWW-F04-IMPL-R1-20261106`\
**收據路徑**：`I:/WinTemp/www-f04-r1-20261106/producer/`（`file-hashes.txt` 與 `file-hashes-r2.txt`）

---

## 1. R1 REVIEW_RED 退修事實與 R2 修正說明

在 R1 完成後，Cursor 獨立複查提出具體 REVIEW_RED（見 `reviewer/review-red-pg-tests.md`），總監 Codex 審閱後核准於同 19 檔白名單內進行 R2 閉環修補。已完成修正及作者自測，待Cursor獨立驗收：

1. **父列鎖與 Counter INSERT 順序**：
   - 原 R1 在 `clientA` 持有 `polls FOR UPDATE` 後才 INSERT counter，因 PostgreSQL 外鍵檢查對父列取 `FOR KEY SHARE` 與父列 `FOR UPDATE` 衝突且無 deadlock，造成自等。
   - **R2 修正**：在 `correction-apply.pg.test.ts` 與 `suspended-correction.pg.test.ts` 中，將 counter INSERT 移至 `clientA` 交易與鎖定之前，杜絕外鍵自等。
2. **四個跨窗案例確定性阻塞觀測與收束**：
   - 原 R1 啟動 `applyPromise` 後立即推進時鐘，未能確定證明 backend 已在 `polls` 鎖上等待。
   - **R2 修正**：
     - 新增 `waitForBlockedOnPoll`，透過 `pg_stat_activity`、`pg_locks` 與 `pg_blocking_pids` 輪詢，確認 apply backend 已取得 `poll_correction_requests` 的 `RowShareLock`（排除普通 SELECT 的 AccessShareLock），且目前 query 為 `polls ... FOR UPDATE` 並由 `clientA` 阻塞後，才推進注入時鐘。
     - 釋放鎖與收束：將 `applyPromise` 外提至 `try` 外，`finally` 區塊先對 `clientA` 執行 `ROLLBACK` 與 `release`，再以 `Promise.allSettled([applyPromise])` 收束非同步工作，防止觀測逾時或失敗時背景寫入污染後續測試。
3. **真實 NULL 計數器與套用重算失敗 PG 副作用斷言**：
   - 原 R1 `correction-request.pg.test.ts` 僅測不存在 poll，未真正測試 NULL。
   - **R2 修正**：
     - 在 `correction-request.pg.test.ts` 中，獨立將缺 poll 與真 NULL 分開。真 NULL 於隔離庫 `try/finally` 中暫時 `DROP NOT NULL`、寫入 NULL、斷言拋出 `CorrectionScoreUnavailableError` 且請求數為 0，`finally` 刪除 NULL 列並恢復 `SET NOT NULL`。
     - 在 `correction-apply.pg.test.ts` 與 `suspended-correction.pg.test.ts` 補齊套用時（> 24h 重算）遇到 NULL 計數器的真 PG 交易測試，斷言整筆交易回滾：標題、狀態、分數、日誌（`poll_correction_logs` 為 0）、公告（`public_notices` 為 0）與治理事件全數維持套用前原狀。
4. **時鐘與 7 日過期守門順序對齊**：
   - 原 R1 在 fresh clock 與 7 日判定前就先檢查 poll 資格，若已過 7 日且問卷已不適格（一般校正路徑如 `suspended` / `correction_pending`，停權校正路徑如 `closed` 等真正不適格狀態），會拋出資格錯誤並回滾，導致請求滯留 `approved`。
   - **R2 修正**：
     - 四條套用路徑（一般 PG、停權 PG、一般 in-memory、停權 in-memory）一致對齊：請求鎖與問卷鎖取得後取單一新鮮時鐘，先執行 7 日過期提交（停權路徑還原 `suspended`），未過期才做問卷狀態資格與重算。
     - `assertApplyTargetShape`（`option_text` 拒絕）嚴格保留在 7 日過期 `COMMIT` 之前，確保 option-text 過期閘門不被繞過。
     - 新增一般與停權路徑「過期 + 不適格狀態」測試，驗證請求正確標記為 `expired`。

---

## 2. AGENTS.md §20 實作報告

### 1. Modified Files（19 檔白名單，實改 18 檔）

*說明：白名單 19 檔中，`src/admin/suspended-correction-service.ts` 原本即直接委託原子 repository，程式碼無須修改，SHA-256 與 git HEAD 完全一致（`279918b7...`）。其餘 18 檔均有精確必要之修改。*

#### 核心產品（12 檔，實改 11 檔）
1. `src/admin/spread-score-stub.ts`：實作 `calculateSpreadScore`（BigInt 安全、`min(N, 100)`）、`isHighSpread`（`score >= 100`）、`calculateSpreadScoreFields(officialVoteCount, submittedAt)`。
2. `src/admin/errors.ts`：新增 `CorrectionScoreUnavailableError`（HTTP 500，`CORRECTION_SCORE_UNAVAILABLE`）。
3. `src/admin/correction-repository.ts`：定義 `POLL_COUNTER_SUM_SQL`（欄名為 `total_rows`, `non_null_rows`, `vote_sum`），題目層聚合、`queryPollOfficialVoteCount`（無計數器有效 0，NULL / 不存在 fail-closed 回滾）與交易內原子建立 `createCorrectionRequestAtomic`。
4. `src/admin/correction-service.ts`：委託原子 repository 確保同交易算分與寫入。
5. `src/admin/in-memory-correction-repository.ts`：記憶體版計數器聚合、原子建立與計分。
6. `src/admin/correction-apply-repository.ts`：鎖齊後取新鮮時鐘、先 7 日過期提交、後適格檢查與 > 24h 同交易重算寫回；`assertApplyTargetShape` 保留在過期 COMMIT 前。
7. `src/admin/correction-apply-service.ts`：傳遞受控 `now` clock 至原子 repository。
8. `src/admin/suspended-correction-service.ts`：*(白名單內，已委託原子 repo，內容未變動)*。
9. `src/admin/suspended-correction-repository.ts`：停權建立同交易算分；停權套用鎖齊後取時鐘、先 7 日過期提交並還原 `suspended`、後適格檢查與 > 24h 同交易重算寫回；`assertApplyTargetShape` 保留在過期 COMMIT 前。
10. `src/admin/suspended-correction-apply-service.ts`：傳遞受控 `now` clock 至原子 repository。
11. `src/admin/in-memory-correction-apply-repository.ts`：記憶體版鎖後新鮮時鐘、先過期提交、後適格檢查與 > 24h 重算。
12. `src/admin/in-memory-suspended-correction-repository.ts`：記憶體版停權校正鎖後新鮮時鐘、先過期提交、後適格檢查與 > 24h 重算。

#### 單元與服務測試（4 檔）
13. `tests/admin/spread-score-stub.test.ts` (9 tests)：邊界 0 / 99 / 100 / >100、BigInt 溢位、24h / 7d 視窗、`isHighSpread`。
14. `tests/admin/correction-service.test.ts` (26 tests)：建立算分、題目層 SUM、NULL 計數器 fail-closed 回滾。
15. `tests/admin/suspended-correction-service.test.ts` (20 tests)：停權算分、`high_spread`（100分）不阻擋合法停權校正、過期 + 不適格狀態先過期。
16. `tests/admin/correction-apply-service.test.ts` (21 tests)：<= 24h 保留原分、> 24h 重算寫回、重算失敗回滾、過期 + 不適格狀態先過期、`option_text` 過期前擋。

#### PostgreSQL 整合測試（3 檔，供 Cursor 執行）
17. `tests/integration/correction-request.pg.test.ts`：分立缺 poll 測試與真實 NULL（DROP/SET NOT NULL）fail-closed 零殘留測試。
18. `tests/integration/correction-apply.pg.test.ts`：24h 保留、> 24h 重算、確定性鎖等待（`RowShareLock` + `polls FOR UPDATE` 阻塞觀測 + allSettled 收束）跨 24h / 跨 7d、過期 + 不適格狀態先過期、重算遇 NULL 完整回滾（標題/分數/狀態/log/notice/governance 全不變）。
19. `tests/integration/suspended-correction.pg.test.ts`：停權校正 `high_spread`（100分）合法套用、確定性鎖等待跨 24h / 跨 7d、過期 + 不適格狀態先過期、重算遇 NULL 完整回滾。

---

### 2. Added or Changed Database Tables
**無（None）。**
未新增或修改任何資料表、欄位或 migration。內部由 `isHighSpread(score: number): boolean => score >= 100` 透過既有 `spread_score_at_submit` 欄位判定，無另存字串或布林欄位。

---

### 3. Added or Changed APIs
**無（None）。**
未新增或修改任何公開 API 或對外 DTO。Spread Score 純為後端內部治理數值，禁止公開或滲入預投票排序。

---

### 4. Privacy and Integrity Check
- **Raw Option Linkage Ban 嚴格遵守**：
  ```sql
  SELECT
    COUNT(*) AS total_rows,
    COUNT(vote_count) AS non_null_rows,
    COALESCE(SUM(vote_count), 0)::text AS vote_sum
  FROM poll_option_vote_counters
  WHERE poll_id = $1
  ```
  純題目層 SUM，絕不選取、記錄或關聯任何 `option_id`、`option_text`、`user_id` 或 `vote_token`。
- **Fail-Closed 完整性**：計數器含 NULL、題目不存在或查詢失敗，立即拋出 generic `CorrectionScoreUnavailableError`，同交易完全回滾。
- **雙審與文字守門**：維持 `requires_dual_admin: true`；`option_text` 修正一律拒絕且位於過期判定之前。

---

### 5. Logs / Metrics / APM / Error Payload Self-Check
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

---

### 6. Tests and Validations Run

| 檢驗命令 | 範疇 | 結果 | 退出碼 |
| :--- | :--- | :--- | :--- |
| `npm run typecheck` | 全專案 TypeScript 靜態檢查 | **PASS** | **0** |
| `npm run build` | 全專案編譯輸出 | **PASS** | **0** |
| `npx vitest run tests/admin/` | 12 個 admin 測試檔（116 項測試） | **116 / 116 PASS** | **0** |
| `npx vitest run tests/polls/` | 39 個 polls 測試檔（241 項測試） | **241 / 241 PASS** | **0** |
| `npx vitest run tests/logging/` | 3 個 logging 測試檔（12 項測試） | **12 / 12 PASS** | **0** |
| `npx vitest run tests/http/` | 40 個 http 測試檔（221 項測試） | **221 / 221 PASS** | **0** |

*註：未執行 Docker 或本機 DB 容器，未更動未授權 DB。PG 整合測試保留由 Cursor 於專用票庫獨立執行。*

---

### 7. Remaining Risks or TODOs
1. **Cursor PG 驗證**：Cursor（`wA:p3`）將在全新隔離庫執行 3 個 PG 整合測試。
2. **凍結狀態**：AGY 實作全數完成並已再次凍結。

---

### 8. Whether Commit/Push Was Performed
**否（Explicit confirmation: No git commit and no git push was performed）。**
既有 126 筆 git 現狀完整保留，未修改白名單以外任何檔案。

---

## 3. 檔案雜湊對照表 (SHA-256)

### R1 原雜湊（存於 `file-hashes.txt`）
```text
7db251c441ef8fade1fd3c438b2e40c0a2e08247c0bc290de0253a34b93c6095  src/admin/spread-score-stub.ts
d78160124cd70ffb2d279090683adf3f0018a812a90787f7fdd30c9f8bc0a862  src/admin/errors.ts
95b9d2fb60362e1292d5c18708e262e3c688fb57ee37c1aed732b02f8f99936b  src/admin/correction-repository.ts
83ec9aeb9b2887ebb8469a4814341970109d14432cde5030c959a799c54d6ad5  src/admin/correction-service.ts
d12d615493c58c7b051e1b5e67c49f099cca6ec96438277467729acee179db28  src/admin/in-memory-correction-repository.ts
60c58f0a7b9454b9bcd0ce7d2f102e980629e3709ce6128dae94c7389c815ef1  src/admin/correction-apply-repository.ts
9e051d19f661fc9766c30fbad05d5cc3b548be931102735bf09aee2bd93eedd4  src/admin/correction-apply-service.ts
279918b7f0da73a355f162c1b5dda3a807ce7a43e491d1432c04175b59a786f6  src/admin/suspended-correction-service.ts
310883ebf7ad2dbdc33e22fb010bcdd52767d951be9199157932ec3739292bd0  src/admin/suspended-correction-repository.ts
e633cf24bfa7b033a0527f9161b482923c1aba36e30b0338550daaef5696f257  src/admin/suspended-correction-apply-service.ts
d61fb1c7a2e8a85eb70b671a1c1f7f4781d8ff1328a7c44fb3d81a959520c019  src/admin/in-memory-correction-apply-repository.ts
fe54daa75b087396e7345fa517e34ea53ad675899d1af95e5cfcb67de307a2b4  src/admin/in-memory-suspended-correction-repository.ts
c35e12909e469e0f54b2657880414655743accd82dcab6641f1278f797e33a41  tests/admin/spread-score-stub.test.ts
3b38655891cd36ce4108efaac2d328a8795454a45f883a5927a1e2d5dd320a43  tests/admin/correction-service.test.ts
e65fa7d2c8799ead16d918d238696aae7898cf3c27ce1306d8b37bf8b0e6f249  tests/admin/suspended-correction-service.test.ts
ebb49b974608cc25b4f9fca996800387beebfd5a28a81817b2ce67dd4b831169  tests/admin/correction-apply-service.test.ts
bf52a1c0f4a118139e816163b996e86dbea0f8fe0b9306787fbd5201d98b9077  tests/integration/correction-request.pg.test.ts
15a5fb65ea1668b5e21060b1288a75a3d98a31a55a424855c01d4031553c347c  tests/integration/correction-apply.pg.test.ts
c580644a4b26e30fef78dd08b93b95b0e986c283cabe3e854021c719606f0c93  tests/integration/suspended-correction.pg.test.ts
```

### R2 最新雜湊（另存於 `file-hashes-r2.txt`）
```text
7db251c441ef8fade1fd3c438b2e40c0a2e08247c0bc290de0253a34b93c6095  src/admin/spread-score-stub.ts
d78160124cd70ffb2d279090683adf3f0018a812a90787f7fdd30c9f8bc0a862  src/admin/errors.ts
95b9d2fb60362e1292d5c18708e262e3c688fb57ee37c1aed732b02f8f99936b  src/admin/correction-repository.ts
83ec9aeb9b2887ebb8469a4814341970109d14432cde5030c959a799c54d6ad5  src/admin/correction-service.ts
d12d615493c58c7b051e1b5e67c49f099cca6ec96438277467729acee179db28  src/admin/in-memory-correction-repository.ts
0e857f09664866d6164f02fdf9d9b220f0871bcdecab746a85a04a5cfabd7266  src/admin/correction-apply-repository.ts
9e051d19f661fc9766c30fbad05d5cc3b548be931102735bf09aee2bd93eedd4  src/admin/correction-apply-service.ts
279918b7f0da73a355f162c1b5dda3a807ce7a43e491d1432c04175b59a786f6  src/admin/suspended-correction-service.ts
66b39072efe0a0cedabfd0d89d72187e070d293035cbde13e85fdca8ce0abcba  src/admin/suspended-correction-repository.ts
e633cf24bfa7b033a0527f9161b482923c1aba36e30b0338550daaef5696f257  src/admin/suspended-correction-apply-service.ts
e28159900e4c3f12774f2a0f4af79b73f8142164820258d9dc5b8e400f23c5aa  src/admin/in-memory-correction-apply-repository.ts
4c5bb36c44a357c8d130677d7e1323fe3fe10421f73e169421debdb14976ce15  src/admin/in-memory-suspended-correction-repository.ts
c35e12909e469e0f54b2657880414655743accd82dcab6641f1278f797e33a41  tests/admin/spread-score-stub.test.ts
3b38655891cd36ce4108efaac2d328a8795454a45f883a5927a1e2d5dd320a43  tests/admin/correction-service.test.ts
269cec1abf2fb98f32f64f93baa2984c72debcd87c030bd38a24ae03f91e2603  tests/admin/suspended-correction-service.test.ts
7404d4e964556ef45fd68e3b7fe20e9c5b598627281a533d92909f2b720722ee  tests/admin/correction-apply-service.test.ts
a76b236e3c648670774745ef9ad4d9c284b300849b60aaec52eae804f0b592e2  tests/integration/correction-request.pg.test.ts
e9c550e94416441bc5aba973e32b012988ed109357b7041d74c5bb5ae77bd8b5  tests/integration/correction-apply.pg.test.ts
cc625f8e6ece701c7014ee821eb455fd96f1bd43e8d277cff7c41acf72376de1  tests/integration/suspended-correction.pg.test.ts
```
