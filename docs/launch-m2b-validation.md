# WWW-M2B 獨立驗證報告（F02）

- 驗證日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 實作提交者：Grok (w5:p2)
- 實作交付文件：[launch-m2b-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-m2b-implementation.md)
- 驗證結論：**PASS_SCOPED (R1 複驗)**（範圍內驗收通過；不代表真實 PostgreSQL 整合通過，不代表正式發布通過，不可據此開啟 M2C 或進行部署）

---

## 1. 驗證背景、R1 主持退件與 F02 核心要求核對

依據 `AGENTS.md` §8（發布後發起人零編輯權）、§9（管理員錯字校正嚴格限於 title／description 錯字，禁止修改 options、禁止增刪選項）、Roadmap M0.1 及 Codex 派工指示，本批次（F02）要求封鎖所有 `option_text` 寫入路徑（包括新建與歷史 approved 套用）。

### 1.1 Codex 主持退件與 R1 缺陷定位（WWW-M2B-R1）
初驗 PASS_SCOPED 被 Codex 退件：
- **缺陷現象**：當已核准之 `option_text` 請求過期（`appliedAt > valid_until`）時，四條套用路徑（normal 與 suspended 之 PG 與 in-memory）均先執行了 `UPDATE ... SET status = 'expired'`（在 suspended 路徑還會恢復問卷為 `suspended`）並提交交易，隨後才呼叫 `assertApplyTargetShape`。
- **違反原則**：違反了「封鎖 option_text 套用時不得產生狀態副作用」的要求。雖然並未造成選項文字改寫或問卷復活，但產生了非預期的 `approved -> expired` 狀態突變。
- **API 狀態序列修正**：先前報告稱「API 一律 400」過於絕對。依實際執行流程：
  1. 權限認證（未授權回 401/403）
  2. 請求存在性與非 approved 狀態檢查（404 或 400 `CORRECTION_REQUEST_NOT_APPROVED`）
  3. `assertApplyTargetShape` 守門（若為 option_text 回 400 `CORRECTION_VALIDATION`）
  4. 過期檢查與狀態寫入（若過期回 400 `CORRECTION_EXPIRED`）
  修正後，option_text 守門嚴格先於過期檢查，因此過期的 option_text 請求將直接在步驟 3 阻斷，不會落入步驟 4。

---

## 2. R1 修前 RED 確認（RED 階段）

Grok 凍結產品程式，僅新增回歸測試檔：
- `tests/admin/option-text-expiry-gate.test.ts`
- `tests/integration/option-text-historical-apply.pg.test.ts`

AGY 於修復前獨立執行測試，確認精確重現失敗：

```powershell
npx vitest run tests/admin/option-text-expiry-gate.test.ts
```

- **Exit Code**：`1`
- **失敗測試與斷言**：
  1. `RED normal: expired approved option_text is rejected before expiry is stored`
     - 失敗斷言：`AssertionError: expected AdminError: Correction request has expired to be an instance of CorrectionValidationError`
     - 實況：拋出 `CorrectionExpiredError`，且 `request.status` 被副作用修改為 `'expired'`。
  2. `RED suspended: expired approved option_text does not expire or unsuspend`
     - 失敗斷言：`AssertionError: expected AdminError: Correction request has expired to be an instance of CorrectionValidationError`
     - 實況：拋出 `CorrectionExpiredError`，且停權問卷被恢復為 `'suspended'`。
  3. `CONTROL normal`、`CONTROL suspended`（合法 title 過期對照）及未過期 `option_text` 均通過。

AGY 具體回報 exit code 1 與斷言錯誤後，通知 Grok 可開始移動 guard 進行最小修復。

---

## 3. R1 最小修復與 GREEN 複驗（GREEN 階段）

Grok 將 `assertApplyTargetShape(request)` 移至四路 expiry 狀態寫入／交易之前：
- `src/admin/correction-apply-repository.ts`（normal PG）
- `src/admin/suspended-correction-repository.ts`（suspended PG）
- `src/admin/in-memory-correction-apply-repository.ts`（normal in-memory）
- `src/admin/in-memory-suspended-correction-repository.ts`（suspended in-memory）

### 3.1 Expiry Gate 重驗（5/5 passed）

執行命令：
```powershell
npx vitest run tests/admin/option-text-expiry-gate.test.ts
```

輸出結果：
```text
 RUN  v3.2.7 I:/Projects/WWW project

 ✓ tests/admin/option-text-expiry-gate.test.ts (5 tests) 3ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  01:37:54
   Duration  247ms
   Exit Code 0
```
- 兩條 RED 測試已轉為 **GREEN**：過期 approved option_text 在執行過期寫入前被拒絕（拋出 `CorrectionValidationError`），請求維持 `approved`，選項文字維持原值，停權問卷維持 `correction_pending`（未恢復亦未復活）。
- 兩條 CONTROL 測試維持通過：合法 `title` 在過期時依然正常轉為 `expired`，保留原業務契約。

### 3.2 完整核心 Admin 測試套件（97/97 passed）

執行命令：
```powershell
npx vitest run tests/admin/typo-guard.test.ts tests/admin/option-text-correction-blocked.test.ts tests/admin/option-text-expiry-gate.test.ts tests/admin/correction-service.test.ts tests/admin/correction-apply-service.test.ts tests/admin/suspended-correction-service.test.ts tests/http/admin-correction-routes.test.ts
```

輸出結果：
```text
 Test Files  7 passed (7)
      Tests  97 passed (97)
   Duration  637ms
   Exit Code 0
```

### 3.3 型別與建置檢查
- `npm run typecheck`（Exit 0）
- `npm run build`（Exit 0）

---

## 4. PostgreSQL 整合測試與未測界線（BLOCKED SCOPE）

執行命令：
```powershell
npx vitest run --config vitest.integration.ts tests/integration/option-text-historical-apply.pg.test.ts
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

**邊界嚴格說明**：
- 執行必須使用 `--config vitest.integration.ts`（預設 vitest 配置已排除 `tests/integration/`）。
- 由於本地未啟動 Docker/PostgreSQL 且無安全的 `www_test` 測試庫，安全守衛阻斷退出（Exit 1）。
- **不可用 in-memory 之測試通過，宣稱真實 PostgreSQL 整合已通過**。真實 PG 整合案例（`tests/integration/option-text-historical-apply.pg.test.ts` 與 `tests/integration/correction-request.pg.test.ts`）保留為 **BLOCKED 待驗**，留待專屬 Staging/CI 部署驗證。未碰觸任何共用或正式資料庫。

---

## 5. 變更檔案自查

- **產品程式碼（Grok 實作）**：
  - `src/admin/correction-apply-repository.ts`
  - `src/admin/suspended-correction-repository.ts`
  - `src/admin/in-memory-correction-apply-repository.ts`
  - `src/admin/in-memory-suspended-correction-repository.ts`
  - `src/admin/correction-apply-target.ts`
  - `src/admin/correction-request-fields.ts`
  - `src/admin/typo-guard.ts`
- **測試程式碼**：
  - `tests/admin/option-text-expiry-gate.test.ts`（新增）
  - `tests/integration/option-text-historical-apply.pg.test.ts`（新增）
  - `tests/admin/option-text-correction-blocked.test.ts`（新增）
  - `tests/admin/correction-apply-service.test.ts`
  - `tests/admin/correction-service.test.ts`
  - `tests/admin/suspended-correction-service.test.ts`
  - `tests/admin/typo-guard.test.ts`
  - `tests/http/admin-correction-routes.test.ts`
  - `tests/integration/correction-request.pg.test.ts`
- **文件**：
  - `docs/launch-m2b-implementation.md`（Grok 交付）
  - `docs/launch-m2b-validation.md`（本報告）

---

## 6. 隱私與日誌合規自查

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

- 拒絕訊息維持固定脫敏常數 `option text corrections are not allowed`。
- 拒絕流程不寫入任何日誌、治理事件或公共公告。

---

## 7. 交付狀態確認

- Git Commit / Push：**未執行**。
- 部署：**未執行**。
- 開啟 M2C：**未執行**。
- 批號判定：**WWW-M2B-R1 PASS_SCOPED**。
