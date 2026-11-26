# WWW-PG-R2 獨立驗證報告（真 PG 提案人阻斷與 Quorum 排除複驗）

- 驗證日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 實作交付者：Grok (w5:p2)
- 實作交付文件：[launch-pg-r2-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-pg-r2-implementation.md)
- 驗證結論：**PASS_VERIFIED**（真實 PostgreSQL 交易下，提案人直接呼叫 repository 提交 approve/reject 均拋出 ProposerCannotApproveError 且呈現零副作用；歷史提案人決定列被嚴格排除於 Quorum 計算，兩位合格非提案人管理員審核始終局；8/8 測試通過，6 支治理 PG 套件 26/26 通過，Typecheck 與 Build 全綠）

---

## 1. 驗證背景與 PG-R2 核心補齊目標

依據 Codex 總監指示，本批次旨在彌補先前的測試缺口（不可僅由 2 個 F03 案例推論全 R2 已在 PG 通過），正式於真實 PostgreSQL 隔離資料庫（`127.0.0.1:5432/www_test`，容器 `wwwproject-postgres-1`）中，針對 `createPgCorrectionDecisionRepository.submitCorrectionDecisionAtomic` 驗證以下四大維度：

1. **一般請求之提案人審核阻斷與零副作用**：
   - 提案人對自身請求直接呼叫 `approve` 或 `reject`，必須拋出 `ProposerCannotApproveError`。
   - **零副作用核查**：在 PG 中，`admin_decision_logs` 筆數完全不增加（0 筆）、`poll_correction_requests.status` 維持 `pending`、`updated_at` 不推進、問卷狀態不變。
2. **停權校正請求之提案人審核阻斷與停權防護**：
   - 停權校正問卷進入 `correction_pending` 後，提案人呼叫 `approve` 或 `reject` 均拋出 `ProposerCannotApproveError`。
   - **停權狀態防護**：問卷嚴格維持 `correction_pending`，絕不提前恢復為 `suspended`。
3. **歷史提案人 Approve 排除 Quorum**：
   - 資料庫中已存在一筆歷史提案人 approve 紀錄（`admin_id = proposerId`）。
   - 第一位合格審核者 Admin B 提交 approve，請求狀態**必須維持 `pending`**，`updated_at` 不得推進。
   - 第二位合格審核者 Admin C 提交 approve，請求狀態**始終局為 `approved`**（日誌共 3 筆）。
4. **歷史提案人 Reject 排除 Quorum**：
   - 資料庫中已存在一筆歷史提案人 reject 紀錄。
   - 第一位合格審核者 Admin B 提交 approve，狀態維持 `pending`。
   - 第二位合格審核者 Admin C 提交 reject，系統依兩位合格審核者之分歧結果終局為 `rejected`（歷史提案人 reject 不得直接終結第一位審核者）。

---

## 2. 獨立測試執行結果

### 2.1 PG-R2 核心測試套件
- **執行指令**：
  ```powershell
  $env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts
  ```
- **Exit Code**：`0`
- **失敗斷言**：無（**8 passed (8/8)**，耗時 484ms）

```text
 RUN  v3.2.7 I:/Projects/WWW project

 ✓ tests/integration/dual-decision-independent.pg.test.ts (8 tests) 484ms
```

### 2.2 6 支治理校正真實 PostgreSQL 套件全量回歸
- **執行指令**：
  ```powershell
  $env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts tests/integration/admin-audit-http.pg.test.ts tests/integration/option-text-historical-apply.pg.test.ts tests/integration/suspended-correction.pg.test.ts tests/integration/correction-decision.pg.test.ts tests/integration/correction-request.pg.test.ts
  ```
- **Exit Code**：`0`
- **結果**：**6 test files passed, 26 tests passed (26/26)**
  - `admin-audit-http.pg.test.ts`：**5 passed**
  - `dual-decision-independent.pg.test.ts`：**8 passed**
  - `option-text-historical-apply.pg.test.ts`：**6 passed**
  - `suspended-correction.pg.test.ts`：**3 passed**
  - `correction-decision.pg.test.ts`：**2 passed**
  - `correction-request.pg.test.ts`：**2 passed**

### 2.3 類型與建置驗證
- `npm run typecheck`：**Exit 0**
- `npm run build`：**Exit 0**

---

## 3. 產品與環境完整性確認

1. **產品原始碼零修改（Zero Product Code Modified）**：
   - 經 Git Status 與 Diff 查核，本批次僅新增/擴充測試案例，產品原始碼（`src/`）完全未變更。
2. **專屬隔離環境健全**：
   - 專用容器 `wwwproject-postgres-1`（`127.0.0.1:5432`）與專屬 volume 維持正常運作，未執行 `down -v`。
   - 本機現有 `open-webui` 容器與其他資料卷完全保留未受干擾。

---

## 4. 依據 AGENTS.md §20 規定之回報格式

### 1. 修改檔案
- 產品原始碼：完全凍結無修改。
- 測試檔案（由 Grok 新增案例，AGY 獨立複驗）：
  - [`tests/integration/dual-decision-independent.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/dual-decision-independent.pg.test.ts)
- 驗證報告（AGY 獨占）：
  - [`docs/launch-pg-r2-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-pg-r2-validation.md)
  - [`docs/launch-pg-validation-readiness.md`](file:///I:/Projects/WWW%20project/docs/launch-pg-validation-readiness.md)
  - [`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)

### 2. 新增或修改資料表
- **無**。

### 3. 新增或修改 API
- **無**。

### 4. 隱私與完整性檢查
- 經真實 PG 交易檢驗，提案人無權進行任何審核動作，寫入被在最前端阻斷，零日誌與狀態副作用。
- 歷史殘留之提案人決定被嚴格過濾於 Quorum 之外，確保雙人審核實質獨立性。
- 未建立任何選民與選項之持久化關聯，完全遵守 Raw Option Linkage Ban。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 執行的測試或驗證
- `vitest.integration.ts` 執行 PG-R2 核心 8 項測試（8/8 passed，Exit 0）。
- `vitest.integration.ts` 執行全量 6 支治理 PG 套件（26/26 passed，Exit 0）。
- `npm run typecheck`（Exit 0）。
- `npm run build`（Exit 0）。

### 7. 剩餘風險或待辦事項（TODOs）
- PG-R2 已達成 `PASS_VERIFIED`，全量治理 PG 套件（26/26）通過。
- 待總監與使用者裁定 M2D 政策與狀態機取捨。
- 準備安排新對話（以 `docs/launch-agy-handoff.md` 為錨點）。

### 8. 是否執行 commit／push
- **否**。完全未執行 `commit`、未執行 `push`、未執行 `deploy`。
