# WWW-F07 獨立驗證報告（F07-A 每日檢舉 5 次配額競態 PASS_SCOPED ＆ F07-B1 席次資格競態方案反駁／RED 驗收）

## Codex：F07-B2 R2 修後複驗（2026-10-31）

Codex 獨立執行 F05/F06/F07、HTTP、frontend、logging 共 15 支套件：**83/83 passed，exit 0**；`npm run typecheck` exit 0。本次產品未修改；先前產品 build exit 0。新增兩支 R2 行為回歸：治理交易內 verify 與 create 必須使用同 checked-out client（pool.query 設為拋錯，單次 connect/BEGIN/COMMIT 且 release）；同一 ID 重複七次必須拒絕且 cases/seats 為零。

首輪完整複驗為 78 passed / 3 failed：三項舊測試使用非法單席 create fixture。只調整測試設置後再驗，不弱化原斷言：F05 standalone lifecycle 改七個不同 ID；F06 歷史重疊案件直接 seed 七席，明示為歷史異常 fixture，不能當作正常抽樣可達性證據。另於 eligibility 測試加入上述兩項 R2 回歸。

修改範圍：`tests/polls/g6-f05-fault-injection-red.test.ts`、`tests/http/g6-f06-portal-isolation.test.ts`、`tests/polls/g6-f07-jury-eligibility-red.test.ts` 與本報告/roadmap；無新增 DB 表、API 或產品行為。執行 `npx vitest run --config vitest.integration.ts tests/integration/g6-f07-jury-eligibility.pg.test.ts` exit 1：`Integration tests require DATABASE_URL`，真 PG 保持 BLOCKED。

OpenCode w6:p6 已完成額外唯讀複查及 inline fake/In-Memory 探針：同 client 綁定、重複七個 ID 拒絕且零寫入、七個不同 ID 正常七席、21/22 候選預算分流成立。Codex 接受 **B2 R2 PASS_SCOPED**。保留非阻斷差異：既有案遇重複 ID 時 In-Memory 先冪等返回、PG adapter 先拒絕輸入，兩者皆不新增殘缺席次；users 排序僅每批內成立，不宣稱跨批全域排序。

上述為 In-Memory / Fake PG 範圍證據，不證明 PostgreSQL 執行期 SQL、並行或生產死鎖安全；最終 statement snapshot 看不見未提交的並行投票。政策探索維持既有行為，歷史孤兒未閉合，整體仍 8/12。未 commit/push/deploy。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## Codex：F07-B2 首次產品交付獨立審核，R2 退件（歷史）

驗證 AGY 額度仍耗盡，本節由 Codex 接手有界審核；未改產品、未重跑全套。作者 33／33、typecheck/build 為作者證據，尚未接受為獨立 PASS。

1. **交易 repository 漏綁新增方法**：`createPgGovernanceTxRepository` 未覆寫 `verifyJuryCandidates`，繼承 baseRepo 後走 `pool.query`，不是交易 client。對目前編譯產物的獨立 fake probe 輸出 `poolQueries=1, clientQueries=0`；與原始碼一致。候選 users 共享鎖不能保持至治理交易提交。已要求綁定同 client 並補完整交易路徑 strict fake 測試。
2. **In-Memory 可產生不滿 7 個不同席次的案件**：以一名合法候選 ID 重複 7 次呼叫 `createJuryCase`，獨立 probe 輸出 `accepted, cases=1, seats=1`。陣列長度未去重，與 PG ANY 查表行為不同。已要求 distinct 資格計數與拒絕重複候選後零寫入的測試。這是 adapter 邊界重現，不宣稱正常 CSPRNG 抽樣會產生重複候選。

探針命令：PowerShell here-string 傳入 `node --input-type=module`，exit 0（成功重現缺陷，非功能 PASS）。Writer `w6:p4` 已收到 R2；獨立修後複驗尚待交付。真 PG、政策探索與歷史孤兒限制未變，scoped 仍 8／12；未 commit／push／deploy。

本節僅記錄假資料探針及程式審核，未新增產品記錄路徑。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

---

## 2026-10-31 獨立驗證者 AGY (`w6:p5`)：WWW-F07-B1 / R1 / R2 席次資格競態方案審查、反駁與可執行 RED 驗收報告

- **驗證時間**：2026-10-31
- **票號**：`WWW-F07-B1`（R2 修訂版：席次資格競態方案閉合 ＋ 可執行 RED／政策探索測試，**產品程式碼 100% 凍結零修改**）
- **分工角色**：
  - **總監（統籌派工／最終驗收裁定／Roadmap 獨占）**：Codex `w6:p2`（獨占 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）
  - **獨立驗證者**：AGY `w6:p5`（Gemini 4 Argon，獨占本 [`docs/launch-f07-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-validation.md) 與獨立探針，零修改產品或作者測試）
  - **唯一產品／測試 Writer**：AGY `w6:p4`（獨占 [`docs/launch-f07-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md)、[`tests/polls/g6-f07-jury-eligibility-red.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f07-jury-eligibility-red.test.ts)、[`tests/integration/g6-f07-jury-eligibility.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f07-jury-eligibility.pg.test.ts)）
- **整體判定**：
  - **WWW-F07-B1（初驗）**：**REJECTED (R1)** — 初版誤稱「單向無鎖 MVCC 讀取即可原子防護場景一至三」並漏列 5 項完整法定資格。
  - **WWW-F07-B1 R1（總監退回 R2）**：總監 Codex 指正 4 點：(1) `SCENARIO 3` (`fulfilled.length <= 1`) 非已核准契約（判定先 `COMMIT` 再正式投票未被 §7 明文禁止，不可靠測試偷渡禁投，6 支 RED 須區分已確認缺陷與政策探索）；(2) 中途失格須分規格明文／現行實作／需新政策，區分初次成案前重選 vs 成案後遞補，且 6/7 為「可能停滯於未結案」而非無條件永遠；(3) 現行判定先取 `poll_jury_cases FOR UPDATE OF c` 再於 `resolveJuryCaseIfComplete` 觸發第 2 輪取候選 `users`，與 R1 `users -> case` 鎖序矛盾，須追蹤真實呼叫鏈；(4) `READ COMMITTED` 可見性為 statement-level snapshot 問題，無共同投票協調時僅能保護明確 snapshot 可見之已 `COMMIT` token。
  - **WWW-F07-B1 R2（複驗）**：**ACCEPTED（四項指正全數閉合入文 ＋ 3 支已確認規格缺陷 RED 與 3 支政策探索 RED 明確分組；產品程式碼 100% 凍結零修改）**。
  - **Scoped 完成計數**：維持 **8/12**（尚不放行 F07-B2，交由總監 Codex `w6:p2` 裁定）。

### 1. R2 四項核心校正獨立核對

1. **時序矩陣與 6 支 RED 測試定性校正（[`docs/launch-f07-implementation.md:162-170`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md#L162-L170)、[`tests/polls/g6-f07-jury-eligibility-red.test.ts:74-243`](file:///I:/Projects/WWW%20project/tests/polls/g6-f07-jury-eligibility-red.test.ts#L74-L243)）**：
   - **時序 A（候選人投票或停權已 `COMMIT` $\rightarrow$ 開案寫入席位之 statement snapshot 可見）**：違反 §7（抽樣排除已有正式投票 token 者）與 §3（active 且個人資料齊全資格），定性為 **【已確認規格缺陷 `[CONFIRMED SPEC DEFECT]`】**（對應 `SCENARIO 1A`、`SCENARIO 1B`、`SQL ATOMICITY` 及 `.pg.test.ts` 的 `CONCURRENCY 1`）。
   - **時序 B（已抽中入座 $\rightarrow$ 提交判定前投票或遭停權）**：§7 僅規範開案抽樣排除，未明文禁止入座後投票或規定判定失效，定性為 **【政策探索 `[POLICY EXPLORATION]`】**（對應 `SCENARIO 2A`、`SCENARIO 2B` 及 `.pg.test.ts` 的 `CONCURRENCY 3`）。
   - **時序 C（陪審員提交判定已 `COMMIT` $\rightarrow$ 事後投正式票）**：§7 與既有規則**未明文禁止**，屬合規允許行為，絕不靠測試或私自實作偷渡「陪審員禁投」。
   - **時序 D（已入座陪審員並行發起正式投票與提交判定）**：兩路徑無共同互斥協調，現行雙雙成功（`fulfilled.length === 2`）；`fulfilled.length <= 1` 僅作為探索雙向互斥假設之 **【政策探索 `[POLICY EXPLORATION]`】**（對應 `SCENARIO 3` 及 `.pg.test.ts` 的 `CONCURRENCY 2`），不視為已核准契約，亦未跳過或刪除測試證據。

2. **中途失格三分類與「初次成案前重選 vs 成案後遞補」（[`docs/launch-f07-implementation.md:171-191`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md#L171-L191)）**：
   - **三分類**：明確拆分為 (1) **規格明文**（§7 抽樣 7 人、排除已有 vote token／發起者／檢舉人、不足 7 人維持原狀、5 票 uphold、無遞補；§3 active 且齊全資格）、(2) **現行實作**（`createJuryCase` 無條件寫入 7 席、`submitJuryJudgment` 僅查 `findOpenJuryAssignment`、`resolveJuryCaseIfComplete` 需滿 7 票結案）、(3) **需新政策裁定**（成案後中途失格若拒絕判定，案件將**可能停滯於 6/7 票未結案**，非無條件永遠）。
   - **初次成案前同交易內重選 vs 成案後遞補**：在初次開案交易尚未持久化 case/seats 前，若部分候選人在寫入席位快照中已失格，從同交易剩餘合格候選人重選湊齊 7 席（不足 7 人則放棄建案、不留 `< 7` 部分席次、保留第 5 筆檢舉），屬於**初次開案抽樣之原子完成**；反之，案件 `COMMIT` 成立後再補抽第 8 人填缺則屬於規格禁止之**成案後遞補**。

3. **真實呼叫鏈追蹤與統一單向四級鎖層級（[`docs/launch-f07-implementation.md:208-269`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md#L208-L269)）**：
   - 已修正 R1 `users -> case` 的錯誤順序，對齊真實呼叫鏈為**統一單向四級鎖層級**：
     - `Level 1`：`pg_advisory_xact_lock(hashtext('www_poll_report_quota'), hashtext(reporterId))`（僅檢舉路徑）
     - `Level 2`：`pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext(pollId))`
     - `Level 3`：`SELECT ... FROM poll_jury_cases c ... FOR UPDATE OF c`（僅判定路徑於 `findOpenJuryAssignment` 取得，**先於任何 `users` 行鎖**）
     - `Level 4`：`SELECT id FROM users WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR SHARE`（於 `maybeOpenJuryCase` / `createJuryCase` 寫入席次前對候選人依 UUID 升冪取得）
   - **路徑 1（檢舉開第 1 輪）**：`Level 1 -> Level 2 -> [Level 3 略] -> Level 4`；**路徑 2（判定結案開第 2 輪）**：`[Level 1 略] -> Level 2 -> Level 3 (Round 1 case) -> Level 4 (Round 2 candidates)`。兩路徑嚴格單向遞增，徹底消除 `users -> case` 與 `case -> users` 的鎖序倒置。
   - **邊界聲明**：同題由 Level 2 諮詢鎖串行化；跨題 `users FOR SHARE` 彼此相容；Writer 3（`UPDATE users`）僅取單一 `users FOR NO KEY UPDATE` 且不取 Level 1~3。同時誠實註明 `hashtext` 具 32-bit 雜湊碰撞可能，並受 `lock_timeout = '2000ms'` / `statement_timeout = '3000ms'` 有界保護，不作「無條件絕對零死鎖」之過度宣稱。

4. **`READ COMMITTED` 敘述級快照可見性、最小治理修補方案與至多 2 個政策選項（[`docs/launch-f07-implementation.md:270-302`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md#L270-L302)）**：
   - **`READ COMMITTED` 敘述級快照邊界**：無共同投票鎖協調時，治理開案之條件 SQL 僅能過濾**該席位寫入 statement 快照建立前已 `COMMIT` 之 `poll_vote_tokens`**（`.pg.test.ts` 的 `CONCURRENCY 1` 已同步對齊為在 `listJuryEligibleUserIds` 後先 `await castOfficialVoteByIndex` 完成 `COMMIT` 再進入 `createJuryCase`），不能宣稱關閉所有開案前未提交或並行投票競態。
   - **最小治理限定部分風險修補方案（不碰 `castOfficialVote` / `auth` / `updateUserProfile`）**：
     1. **不耐久保存 `< 7` 部分席次**：開案寫入席位時對候選 `users` 取 `Level 4 (ORDER BY id ASC FOR SHARE)` 並以條件 SQL 複核全部 5 項法定資格；若部分候選人失格則於同交易內重選湊齊 7 席，若總合格人數 `< 7` 則整筆開案放棄（0 case、0 seats）。
     2. **合格不足 7 人保留第 5 筆檢舉**：不足 7 人放棄開案時正常提交第 5 筆 `poll_reports`。
     3. **絕不吞掉真 DB 錯誤**：連線中斷、語法／約束錯誤、lock/statement timeout 等真 DB 異常一律如實拋出並回滾。
   - **至多 2 個真正需人類裁定之政策選項（附利弊）**：
     - **政策選項 1（成案後投票與判定之優先權）**：**1-A 治理審查優先**（審理期間禁投，需改 `castOfficialVote` 熱路徑並限制投票權）vs **1-B 投票優先／兩者獨立**（維持 `castOfficialVote` 100% 獨立極短交易與投票權，容許入座後投票）。
     - **政策選項 2（成案後陪審員中途失格之終局處置）**：**2-A 嚴格拒絕判定 ＋ 新增缺額終局／管理員介入規則**（防止失格者判案，但需新造門檻或介入規則以解開 6/7 可能停滯）vs **2-B 入座時點快照資格**（資格於成案入座時鎖定，無需改動 7 票門檻與禁止遞補規則，但停權前已獲派席位仍可完成該案判定）。

### 2. 可執行 RED／政策探索測試與 PG 門禁獨立實跑證據（實際命令與退出碼）

1. **F07-B1 R2 可執行測試（3 支已確認規格缺陷 RED ＋ 3 支政策探索 RED，共 6/6 exit 1）**：
   - 命令：`npx vitest run tests/polls/g6-f07-jury-eligibility-red.test.ts`
   - 退出碼：**exit 1（6 failed / 6 tests）**
     - `SCENARIO 1A [CONFIRMED SPEC DEFECT]`：候選人於抽樣讀取後、寫入席位前完成正式投票，現況仍被寫入 `poll_jury_seats` → **RED**
     - `SCENARIO 1B [CONFIRMED SPEC DEFECT]`：候選人於抽樣讀取後、寫入席位前遭停權（`status = 'suspended'`），現況仍被寫入 `poll_jury_seats` → **RED**
     - `SQL ATOMICITY [CONFIRMED SPEC DEFECT]`：現況 `createJuryCase` 無條件寫入席位，未複核完整 5 項法定資格 → **RED**
     - `SCENARIO 2A [POLICY EXPLORATION]`：探索已入座陪審員先投票再提交判定（現況雙雙成功）→ **RED（政策探索）**
     - `SCENARIO 2B [POLICY EXPLORATION]`：探索已入座陪審員遭停權後提交判定（現況仍成功）→ **RED（政策探索）**
     - `SCENARIO 3 [POLICY EXPLORATION]`：探索已入座陪審員並行投票與提交判定（現況 `fulfilled.length === 2`）→ **RED（政策探索）**
2. **F07-A 既有配額測試回歸**：
   - 命令：`npx vitest run tests/polls/g6-f07-report-quota.test.ts`
   - 退出碼：**exit 0（8/8 passed）**
3. **真實 PostgreSQL 整合測試門禁**：
   - 命令：`npx vitest run --config vitest.integration.ts tests/integration/g6-f07-jury-eligibility.pg.test.ts`
   - 退出碼：**exit 1**（`Integration tests require DATABASE_URL`；Docker daemon 離線，真 PG 維持 `BLOCKED`）
4. **靜態型別與建置**：
   - `npm run typecheck` → **exit 0**
   - `npm run build` → **exit 0**

### 3. AGENTS.md §20 獨立驗證合規自查（WWW-F07-B1 R2）

1. **修改檔案**：
   - 獨立驗證者 (`w6:p5`) 僅更新：[`docs/launch-f07-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-validation.md)（未改產品、未改作者測試、未改 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）。
   - 唯一 Writer (`w6:p4`) 僅修改：[`docs/launch-f07-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md)（§6~§11）、[`tests/polls/g6-f07-jury-eligibility-red.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f07-jury-eligibility-red.test.ts)、[`tests/integration/g6-f07-jury-eligibility.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f07-jury-eligibility.pg.test.ts)。**產品程式碼（`src/`、`public/`）與 `migrations/` 100% 零修改**。
2. **新增或修改資料表**：無。
3. **新增或修改 API**：無。
4. **隱私與完整性檢查**：嚴守三大核心原則與 Raw Option Linkage Ban，未觸碰正式投票交易、分片計數器或 Token TTL。
5. **日誌／metrics／APM／錯誤 payload 自查**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
6. **執行的測試或驗證**：如上節第 2 點所列。
7. **剩餘風險或待辦事項**：等待總監 Codex (`w6:p2`) 審核 F07-B1-R2 並裁定後續範圍；尚不放行 F07-B2；Scoped 計數維持 **8/12**。
8. **是否執行 commit／push**：否，未執行 commit、push 或 deploy。

---

## 2026-10-31 獨立驗證者 AGY (`w6:p5`)：WWW-F07-A 每日檢舉上限 5 次跨題競態防護（鎖序方案、RED 基線與最小修復 GREEN 驗收）

- **驗證時間**：2026-10-31
- **票號**：`WWW-F07-A`（僅涵蓋「每日檢舉上限 5 次 `count -> insert` 跨題競態防護」；席次資格競態留待 `WWW-F07-B`）
- **分工角色**：
  - **總監（統籌派工／最終驗收裁定／Roadmap 獨占）**：Codex `w6:p2`（獨占 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md)）
  - **獨立驗證者**：AGY `w6:p5`（Gemini 4 Argon，獨占本 [`docs/launch-f07-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-validation.md) 與獨立探針，零修改產品或作者測試）
  - **唯一產品／測試 Writer**：AGY `w6:p4`（獨占產品、測試與 [`docs/launch-f07-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md)）
- **整體判定**：
  - **WWW-F07-A 方案與 RED 基線審查**：**ACCEPTED**（`npx vitest run tests/polls/g6-f07-report-quota.test.ts` 於修復前為 **3 failed / 4 passed，exit 1**，精準重現跨題 `4+2` 得 2 成功、`0+6` 得 6 成功及交易外額度計數三項 RED）。
  - **WWW-F07-A 最小產品修復（RED → GREEN）**：**PASS_SCOPED（In-Memory 並行與故障回滾 + Fake PG Adapter 單一交易／三級鎖序 + Service fallback 本地鎖序獨立探針全數通過；提請總監 `w6:p2` 裁定）**。
  - **未閉合邊界與計數口徑（不誇大、不將 Fake PG Adapter 當真 PG）**：
    - **真實 PostgreSQL 執行期並行與額度驗證**：**BLOCKED**（`npx vitest run --config vitest.integration.ts tests/integration/g6-f07-report-quota.pg.test.ts` → **exit 1**；Docker daemon 未運行）。Fake PG Adapter 測試僅驗證 SQL 序列與連線管理，**不代替真實 PG 執行驗證**。
    - **F07-B（席次資格競態）**：尚未開啟（本票絕不宣稱 F07 整體結案，亦不自行開啟 F07-B）。
    - **Scoped 完成計數**：維持 **8/12** 不變。

---

## 1. 核心反駁與驗證清單逐項核對

### 1.1 每人跨題協調鎖 vs 每題治理鎖（非每題鎖冒充配額保護）
- **核對源碼**：
  - [`src/polls/repository.ts:855-889`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L855-L889)：`withGovernanceTransaction(pool, pollId, operation, options?: { reporterId?: string })` 在 `options?.reporterId` 存在時，於單一 checked-out `PoolClient` 交易內依序執行：
    1. `BEGIN`
    2. `SET LOCAL lock_timeout = '2000ms'`
    3. `SET LOCAL statement_timeout = '3000ms'`
    4. **Level 1 檢舉人跨題配額諮詢鎖**：`SELECT pg_advisory_xact_lock(hashtext('www_poll_report_quota'), hashtext($1::text))`（參數 `[options.reporterId]`）
    5. **Level 2 題目治理諮詢鎖**：`SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))`（參數 `[pollId]`）
  - [`src/polls/in-memory-repository.ts:854-890`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts#L854-L890)：當傳入 `options?.reporterId` 時，以 `withReporterQuotaLock(options.reporterId, () => withPollGovernanceLock(pollId, runTx))` 實現相同的二級 FIFO 互斥鎖序。
  - [`src/polls/service.ts:556-561`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L556-L561)：`submitPollReport` 呼叫 `repository.withGovernanceTransaction(pollId, executeInTx, { reporterId: userId })`，且在無 `withGovernanceTransaction` 之 fallback 路徑同樣以 `withLocalReporterQuotaMutex(userId, () => withLocalPollGovernanceMutex(pollId, () => executeInTx(repository)))` 保持一致鎖序。

### 1.2 鎖序設計、有界等待與 `hashtext` 雜湊碰撞證據邊界校正
- **三級固定請求順序（Code-Level Lock Request Order）**：
  - `submitPollReport`：`Level 1 (www_poll_report_quota, reporterId)` $\rightarrow$ `Level 2 (www_poll_jury, pollId)`
  - `submitJuryJudgment`：`Level 2 (www_poll_jury, pollId)` $\rightarrow$ `Level 3 (poll_jury_cases FOR UPDATE OF c)`（不請求 Level 1）
  - `castOfficialVote`：不請求上述治理諮詢鎖。
- **按 Key 協調 vs `hashtext` 雜湊碰撞限制（證據措辭校正）**：
  - 本設計屬於**按 Key 協調（非刻意設計之單一全域鎖）**。
  - **重要限制**：PostgreSQL `hashtext(...)` 回傳 32-bit `int4`，不同 `reporterId` 或 `pollId` 在數學上仍存在 32-bit 雜湊碰撞可能（若發生碰撞，兩個不同使用者或不同題目會在同一 `int4` 鎖鍵上產生偶發等待）。此外，Fake PG Adapter 與 In-Memory 測試僅驗證代碼層之 SQL 請求順序與記憶體互斥語義，**不可用 Fake Adapter 證據斷言「所有不同使用者永不互阻」或「生產環境絕對無死鎖」**；真實鎖爭用與交易行為仍待真實 PostgreSQL 環境恢復後驗證。
- **有界等待**：交易內設置 `SET LOCAL lock_timeout = '2000ms'` 與 `SET LOCAL statement_timeout = '3000ms'`，防止無限期鎖等待。

### 1.3 同 DB 交易 `PoolClient` 內執行 Quota Count 與 Insert
- **核對源碼**：
  - [`src/polls/service.ts:529-554`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L529-L554)：已移除原先交易外的 `repository.countReporterPollReportsSince(...)`，改於 `executeInTx(txRepo)` 內部先執行 `await txRepo.countReporterPollReportsSince(userId, utcDayStart(currentTime))`，達 `POLL_REPORT_DAILY_LIMIT` (5) 即拋出 `PollReportDailyLimitError` 觸發交易 `ROLLBACK`；未達上限才在同一個 `txRepo`（綁定同一個 `PoolClient`）執行 `txRepo.insertPollReport(...)` 與 `maybeOpenJuryCase(txRepo, ...)`。
- **獨立探針驗證**：確認 `fakePool.query` 完全不會收到 `COUNT(*) ... FROM poll_reports WHERE reporter_id = $1`（`poolCountQueryCalled === false`），該查詢 100% 在 `fakeClient.query` 的 `BEGIN ... COMMIT` 區間內且於兩把諮詢鎖之後執行。

### 1.4 跨題並行、獨立配額、回滾退還額度與既有契約驗證
- **`CONCURRENCY 1`（4 既有 + 2 跨題並行）**：同一檢舉人於 Poll 0..3 已送 4 筆後，對 Poll 4 與 Poll 5 並行送出，嚴格 `1 fulfilled / 1 rejected (PollReportDailyLimitError)`，當日總計 `5` 筆。
- **`CONCURRENCY 2`（0 既有 + 6 跨題並行）**：同一檢舉人對 Poll 0..5 同時送出 6 筆，嚴格 `5 fulfilled / 1 rejected (PollReportDailyLimitError)`，當日總計 `5` 筆。
- **`ISOLATION`（不同檢舉人獨立配額）**：User A 與 User B 同時對 5 題並行檢舉，雙方皆 `5 fulfilled`，互不干擾或消耗對方額度。
- **`FAULT RECOVERY`（寫入或開案失敗回滾不消耗額度）**：檢舉人已有 4 筆檢舉，第 5 筆檢舉同時為 Poll 4 的第 5 筆檢舉（觸發 `createJuryCase`）；當 `insertPollReport` 成功後 `createJuryCase` 拋錯時，整筆短交易原子回滾，檢舉人今日額度精準退回 `4` 筆、Poll 4 檢舉數退回 `4` 筆；隨後重試成功開案並將今日額度推進至 `5` 筆。
- **`DUPLICATE CONTRACT` 與 `DATE BOUNDARY`**：重複檢舉同一題仍拋出 `PollReportDuplicateError` 且不額外消耗配額；跨 UTC 日界（`utcDayStart`）後前一日 5 筆檢舉不計入今日額度。
- **`Fake PG Adapter`（2 支測試）**：驗證正常路徑單一 `BEGIN -> SET LOCAL -> Level 1 reporter lock -> Level 2 poll lock -> quota count -> INSERT INTO poll_reports -> COMMIT` 與單一 `release()`；以及當交易內 `countReporterPollReportsSince` 回傳 `5` 時拋出 `PollReportDailyLimitError`、執行 `ROLLBACK`、不發 `COMMIT`、不執行 `INSERT INTO poll_reports`，且 `releaseCalls === 1`。

---

## 2. AGENTS.md §20 獨立驗證合規自查（WWW-F07-A）

### 1. 修改檔案
- **獨立驗證者 (`w6:p5`) 僅新增／更新**：
  - [`docs/launch-f07-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-validation.md)（本報告）
  - **產品程式碼、作者測試與 [`docs/www-project-launch-roadmap-2026-10-29.md`](file:///I:/Projects/WWW%20project/docs/www-project-launch-roadmap-2026-10-29.md) 完全零修改**。
- **唯一 Writer (`w6:p4`) 修改檔案（已獨立核對嚴守白名單）**：
  - [`src/polls/service.ts`](file:///I:/Projects/WWW%20project/src/polls/service.ts)
  - [`src/polls/repository.ts`](file:///I:/Projects/WWW%20project/src/polls/repository.ts)
  - [`src/polls/in-memory-repository.ts`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts)
  - [`tests/polls/g6-f07-report-quota.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f07-report-quota.test.ts)
  - [`tests/integration/g6-f07-report-quota.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f07-report-quota.pg.test.ts)
  - [`docs/launch-f07-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-implementation.md)

### 2. 新增或修改資料表
- **無**（0 migrations，重用既有 `poll_reports` 資料表計數，未新增額度追蹤表、治理事件或排程）。

### 3. 新增或修改 API
- **無**（外部 HTTP API 與錯誤契約完全不變）。

### 4. 隱私與完整性檢查
- 嚴格遵守 MVP 三大核心原則與 Raw Option Linkage Ban。
- 未觸碰正式投票 [`castOfficialVote`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L397)、分片計數器、投票 Token TTL、auth 或 logging。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 執行的測試或驗證（實際命令與退出碼）
1. **F07-A 修復前 RED 基線獨立實跑**：
   - `npx vitest run tests/polls/g6-f07-report-quota.test.ts` → **exit 1（3 failed / 4 passed，共 7 tests）**
2. **F07-A 修復後 GREEN 與 G6 / F05 / F06 / Logging 回歸套件獨立實跑**：
   - `npx vitest run tests/polls/g6-f07-report-quota.test.ts tests/polls/g6-f05-fault-injection-red.test.ts tests/polls/g6-poll-jury.test.ts tests/polls/g6-poll-jury-ranking-source-guard.test.ts tests/polls/g6-poll-jury-schema-guard.test.ts tests/polls/g6-f06-assignment-red.test.ts tests/http/g6-poll-jury-routes.test.ts tests/http/g6-f06-assignment-red.test.ts tests/http/g6-f06-portal-isolation.test.ts tests/frontend/g6-poll-jury.test.ts tests/frontend/g6-f06-blind-red.test.ts tests/frontend/g6-f06-portal-ui.test.ts tests/logging/safe-diagnostic.test.ts tests/logging/scrubber.test.ts` → **exit 0（14 files passed, 69/69 tests passed；含 `g6-f07-report-quota.test.ts` 8/8 passed、`g6-f05-fault-injection-red.test.ts` 13/13 passed）**
3. **獨立驗證探針（Service fallback 跨 6 題並行限額 + PG Pool 外洩計數防禦與鎖參數核對）**：
   - `node --input-type=module -e "..."` → **exit 0（`F07_A_INDEPENDENT_PROBE_OK`）**
4. **真實 PostgreSQL 整合測試門禁檢查**：
   - `npx vitest run --config vitest.integration.ts tests/integration/g6-f07-report-quota.pg.test.ts` → **exit 1（`Integration tests require DATABASE_URL`；真 PG 維持 `BLOCKED`）**
5. **型別檢查與建置**：
   - `npm run typecheck` → **exit 0**
   - `npm run build` → **exit 0**

### 7. 剩餘風險或待辦事項
- **真實 PostgreSQL 執行期驗證**：維持 `BLOCKED`（Docker daemon 離線；不將 Fake PG Adapter 當作真 PG 驗證）。
- **F07-B（席次資格競態）**：留待總監 Codex (`w6:p2`) 審核 F07-A 後決定是否派發，不自行開啟。
- **Scoped 完成計數**：維持 **8/12**，不宣稱 F07 整體結案。

### 8. 是否執行 commit／push
- **否**。完全未執行 `commit`、未執行 `push`、未執行 `deploy`。
