# WWW-M2C 獨立驗證報告（F03）

- 驗證日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 實作提交者：Grok (w5:p2)
- 實作交付文件：[launch-m2c-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-m2c-implementation.md)
- 驗證結論：**PASS_SCOPED (含 R1、R2 複驗)**（範圍內驗收通過；不代表真實 PostgreSQL 整合通過，不代表正式發布通過，不可據此開啟 M2D 或進行部署）

---

## 1. 驗證背景與 F03 核心要求核對

依據 `AGENTS.md` §9、§11（雙人管理員獨立審核原則：兩位管理員必須獨立提交，提交前絕不可看到彼此決定；分歧則 reject；嚴禁循序審查或共享草稿狀態）、Roadmap F03 及使用者正式裁定，本批次（F03）要求：
1. **雙人獨立結案契約**：
   - 審核者的第一筆決定（無論 approve 或 reject）均不得使請求終局結案，請求維持 `pending`。
   - 兩筆決定均為 `approve` 時，終局為 `approved`。
   - 兩筆決定分歧（一 approve 一 reject）或兩筆皆為 `reject` 時，於第二筆提交時終局結案為 `rejected`。
2. **提案人全面排除審核權限（Self-Decision Ban，POLICY_PENDING 解除）**：
   - 提案人對自身建立之請求提交 `approve` 或 `reject`，必須在**任何狀態寫入前被阻斷**（回傳 403 / `ProposerCannotApproveError`）。
   - **零副作用防護**：阻斷時不得寫入任何決策日誌、不得變更請求 `status`、不得推進 `updated_at`、不得變更停權問卷狀態。
   - **雙路徑嚴密守門**：PostgreSQL repository 直接呼叫（Client 交易）與 In-memory repository 均在寫入前嚴密攔截。
   - **Quorum 排除提案人**：歷史殘留之提案人決定絕不得計入 Quorum 計算；歷史已終局紀錄維持原狀不作破壞性回溯。
3. **停權問卷防護**：
   - 第一筆審核者 `reject` 時，停權問卷**不得提前恢復為 `suspended`**，維持 `correction_pending`。
   - 僅在雙人審查終局判斷為 `rejected` 時，才將問卷恢復為 `suspended`。
4. **旁路資訊遮蔽（Anti-Leakage Projections）**：
   - 尚未提交之第二位管理員查詢 `review-context`、單筆 `audit-record` 或 `global queue` 時，第一位管理員之決定不得洩漏。
   - 第一筆決定不得變更請求之 `updated_at` 時間戳，避免未提交者透過時間差推知另一審核者已採取動作。
   - 若歷史 pending 請求已有首筆 approve，單筆 audit 查詢時對未提交者一律遮蔽投影為 `submitted_at`。
   - timeline、count、status、cursor 與排序對未提交者完全一致。
5. **既有契約守護**：
   - 同一管理員不可重複提交（`CorrectionDecisionAlreadySubmittedError`）。
   - 未授權拒絕（401/403）。

---

## 2. WWW-M2C-R2 提案人審核完全封鎖驗證（User Ruling）

### 2.1 R2 修前 RED 確認（RED 階段）
Grok 凍結產品程式，新增修前回歸測試。AGY 執行確認 2 項 RED 失敗與 1 項假綠缺陷：
- `tests/admin/proposer-decision-red.test.ts`
- `tests/http/admin-proposer-decision-red.test.ts`
- **Exit Code**：`1`（2 failed | 2 passed）。
- 失敗現象：
  1. `proposer cannot decide RED > RED proposer reject is refused before any decision log, status, or restore`：提案人提交 reject 意外被接受，寫入決策日誌、變更狀態為 rejected 並恢復停權問卷（承諾 resolved 而非 reject 403）。
  2. `HTTP proposer decision RED > RED proposer reject returns 403 and leaves the request pending`：HTTP API 回傳 200 而非 403。
- **獨立驗證查出假綠（False Green）**：
  - `proposer cannot decide RED > RED a historical proposer approve does not count toward quorum` 意外 PASS。AGY 查出係因 `in-memory-correction-decision-repository` 使用了獨立閉包陣列 `decisionRows = []`，未共享 base 日誌；而在真實 PG 中直接查 SQL 會被計入。AGY 即時反饋 Grok，要求 in-memory 共享 `base.decisionLogs` 且 PG 與 in-memory 計算 quorum 時均須排除 `requester_admin_id`。

### 2.2 R2 最小修復與 GREEN 複驗（GREEN 階段）
Grok 完成修復：
- `src/admin/correction-decision-service.ts`：提案人無論 approve 還是 reject 均拋出 `ProposerCannotApproveError`（HTTP 403）。
- `src/admin/correction-decision-repository.ts`（PG）：在交易最前端阻斷提案人；在 `resolveNextRequestStatus` 的 SQL 中過濾 `WHERE admin_id <> $3`（排除提案人）。
- `src/admin/in-memory-correction-decision-repository.ts`：在最前端阻斷提案人；共享 `base.decisionLogs`；在計算 quorum 時過濾 `row.admin_id !== requesterAdminId`。

#### 重驗核心測試套件（53/53 passed，Exit 0）：
```powershell
npx vitest run tests/admin/proposer-decision-red.test.ts tests/http/admin-proposer-decision-red.test.ts tests/admin/correction-decision-service.test.ts tests/http/admin-correction-routes.test.ts
```
- **Exit Code**：`0`（4 個測試檔案，53 項測試全數通過）。
- 提案人提交 reject 在服務層與資料庫層均嚴密阻斷（403），零日誌寫入，狀態維持 `pending`。
- 歷史殘留之提案人決定被嚴格排除於 Quorum 計算之外。

---

## 3. 全量 M2C 盲審與回歸測試套件驗收（111/111 passed）

執行命令：
```powershell
npx vitest run tests/admin/proposer-decision-red.test.ts tests/http/admin-proposer-decision-red.test.ts tests/admin/historical-pending-audit-red.test.ts tests/admin/dual-decision-blind-red.test.ts tests/http/admin-dual-decision-blind-red.test.ts tests/admin/correction-decision-service.test.ts tests/http/admin-correction-routes.test.ts tests/http/admin-audit-routes.test.ts tests/admin/suspended-correction-service.test.ts tests/admin/correction-apply-service.test.ts tests/admin/correction-audit-read-service.test.ts
```

輸出結果：
```text
 RUN  v3.2.7 I:/Projects/WWW project

 ✓ tests/admin/correction-audit-read-service.test.ts (3 tests) 8ms
 ✓ tests/admin/historical-pending-audit-red.test.ts (3 tests) 4ms
 ✓ tests/admin/correction-decision-service.test.ts (13 tests) 8ms
 ✓ tests/admin/correction-apply-service.test.ts (15 tests) 7ms
 ✓ tests/admin/proposer-decision-red.test.ts (3 tests) 5ms
 ✓ tests/admin/dual-decision-blind-red.test.ts (7 tests) 6ms
 ✓ tests/admin/suspended-correction-service.test.ts (17 tests) 7ms
 ✓ tests/http/admin-proposer-decision-red.test.ts (1 test) 30ms
 ✓ tests/http/admin-dual-decision-blind-red.test.ts (1 test) 36ms
 ✓ tests/http/admin-audit-routes.test.ts (12 tests) 105ms
 ✓ tests/http/admin-correction-routes.test.ts (36 tests) 150ms

 Test Files  11 passed (11)
      Tests  111 passed (111)
   Duration  700ms
   Exit Code 0
```

### 3.1 靜態型別與建置檢查
- `npm run typecheck`（Exit 0）
- `npm run build`（Exit 0）

---

## 4. PostgreSQL 整合測試與未測界線（BLOCKED SCOPE）

執行命令：
```powershell
npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts tests/integration/correction-decision.pg.test.ts tests/integration/suspended-correction.pg.test.ts tests/integration/admin-audit-http.pg.test.ts
```

輸出結果：
```text
Integration tests require DATABASE_URL (opt-in, local/manual only).

Use an isolated database named www_test (PostgreSQL 17+). Example:
  docker compose -f docker-compose.test.yml up -d
  set DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/www_test
  npm run migrate
  npm run test:integration
```

**邊界確認**：
- 必須使用 `--config vitest.integration.ts` 執行。
- 本地環境因未啟動 Docker/PostgreSQL 且無安全的 `www_test` 測試庫，安全守衛阻斷退出（Exit 1）。
- **不可用 in-memory 測試通過宣稱真實 PG 整合已通過**。真實 PG 整合案例列為 **BLOCKED 待驗**，未碰觸任何共用或正式資料庫。

---

## 5. 變更檔案自查

- **產品程式碼（Grok 實作）**：
  - `src/admin/correction-decision-repository.ts`
  - `src/admin/correction-decision-service.ts`
  - `src/admin/in-memory-correction-decision-repository.ts`
  - `src/admin/correction-audit-read-service.ts`
- **測試程式碼**：
  - `tests/admin/proposer-decision-red.test.ts`（新增）
  - `tests/http/admin-proposer-decision-red.test.ts`（新增）
  - `tests/admin/historical-pending-audit-red.test.ts`（新增）
  - `tests/admin/dual-decision-blind-red.test.ts`（新增）
  - `tests/http/admin-dual-decision-blind-red.test.ts`（新增）
  - `tests/integration/dual-decision-independent.pg.test.ts`（新增）
  - `tests/admin/correction-decision-service.test.ts`
  - `tests/http/admin-correction-routes.test.ts`
  - `tests/admin/suspended-correction-service.test.ts`
  - `tests/admin/correction-apply-service.test.ts`
- **文件**：
  - `docs/launch-m2c-implementation.md`（Grok 交付）
  - `docs/launch-m2c-validation.md`（本報告）

---

## 6. 隱私與日誌合規自查

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

- 決策審核流程不涉及投票選項或身分關聯。
- 未提交者的 audit 與 review-context 投影完全遮蔽另一方判斷與時間戳。

---

## 7. 交付狀態確認

- Git Commit / Push：**未執行**。
- 部署：**未執行**。
- 開啟 M2D：**未執行**。
- 批號判定：**WWW-M2C-R2 PASS_SCOPED**。
