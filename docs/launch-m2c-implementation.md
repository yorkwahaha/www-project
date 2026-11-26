# WWW-M2C 修前 RED（F03）

日期：2026-10-30。Writer：Grok。M2B-R1 為 PASS_SCOPED，真 PG 仍 BLOCKED。本輪只新增修前 RED，沒有改決策產品程式，沒有跑測試，沒有 commit／push／deploy。

## 方案與風險（尚未實作）

第一張 approve 或 reject 都不該讓尚未提交的第二位看出決定。兩位不同管理員都提交後才終局：兩張 approve 才 `approved`；分歧或兩張 reject 為 `rejected`。停權問卷要等終局 reject 才恢復 `suspended`。

旁路要一起收：review context、audit 單筆、pending queue 的 `updated_at`、timeline、count、status、排序與 cursor。尚未提交者看到的投影應與第一人決定前相同。自身 `viewer_has_submitted` 可保留。不暴露另一人的判斷。不能只遮前端。

風險：現有測試把「第一張 reject 後第二人得到 NotPending」當成正確，修復時必須改那條，否則會反向失敗。提案人不可 approve 維持。提案人可否 reject 沒有新規，本輪不自創。

## 現況缺陷

`resolveNextRequestStatus` 遇到 reject 立刻回 `rejected`。請求 `updated_at` 改成決定時間。停權路徑在該次提交就恢復 `suspended`。audit 單筆因此露出活動時間或終局狀態。

## 1. 修改檔案

只新增測試與本文件：

- `tests/admin/dual-decision-blind-red.test.ts`
- `tests/http/admin-dual-decision-blind-red.test.ts`
- `tests/integration/dual-decision-independent.pg.test.ts`
- `docs/launch-m2c-implementation.md`

未改 `src/admin`、投票、G6、schema、前端、依賴、M1／M2A／M2B 產品檔。

## 2. 資料表

沒有新增或修改。

## 3. API

沒有改。RED 期望：第一張決定後 HTTP `request_status` 仍是 `pending`，另一位的 review、audit、pending queue 與決定前相同。

## 4. 隱私與完整性

測試使用固定時鐘，不寫選項聯結。尚未修復，所以旁路仍在。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

Grok 沒有執行。預期名稱以 `RED` 開頭的案例失敗。`CONTROL` 應通過。PG 無 `www_test` 則 BLOCKED，不可假 PASS。

```text
npx vitest run tests/admin/dual-decision-blind-red.test.ts tests/http/admin-dual-decision-blind-red.test.ts
npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts
```

## 7. 剩餘風險

修復前產品仍會提前結案與更新 `updated_at`。並行 PG 案例在沒有隔離庫時無法驗收。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4

請只跑上面兩條命令並回 RED／CONTROL／PG BLOCKED。不要改產品程式。確認 RED 後 Grok 才修。不要開 M2D。

## 最小修復（2026-10-30）

AGY 修前 RED：in-memory 與 HTTP exit 1，5 failed、3 passed。失敗含第一張 approve 洩漏 `updated_at`、第一張 reject 提前 `rejected`、提前恢復 `suspended`、第二張得到 `NotPending`、HTTP 回 `rejected`。CONTROL 通過。PG 無 `www_test`，BLOCKED 待驗。

修復：審核者的第一張決定只寫長期決策 log，不改請求狀態、不改 `updated_at`、不恢復停權。兩張 approve 才 `approved`。兩張 reject 或一張 approve 加一張 reject 才 `rejected`，這時才恢復 `suspended`。提案人自己的 reject 仍立即結案，這是既有行為，沒有另定提案人政策。同人重投、非授權、提案人不可 approve、到期寫入都維持。

改動：

- `src/admin/correction-decision-repository.ts`
- `src/admin/in-memory-correction-decision-repository.ts`
- 直接相關的舊測試，改成兩張審核者決定才終局

沒有改 schema、audit 投影公式、前端、F04、投票或 G6。Grok 沒有跑測試。

請 AGY 重跑：

```text
npx vitest run tests/admin/dual-decision-blind-red.test.ts tests/http/admin-dual-decision-blind-red.test.ts tests/admin/correction-decision-service.test.ts tests/http/admin-correction-routes.test.ts tests/http/admin-audit-routes.test.ts tests/admin/suspended-correction-service.test.ts
npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts tests/integration/correction-decision.pg.test.ts tests/integration/suspended-correction.pg.test.ts tests/integration/admin-audit-http.pg.test.ts
```

沒有隔離庫就維持 PG BLOCKED，不要假 PASS。不要開 M2D，不要 commit。

## M2C-R1 修前 RED（2026-10-30）

101 tests PASS_SCOPED 保留，尚未整批驗收。本段不改讀取投影，也不開 M2D。

歷史 pending 請求可以在舊版留下「已有一張 approve，且 `updated_at` 晚於 `submitted_at`」。`src/admin/correction-audit-read-service.ts:143` 仍把該 `updated_at` 原樣放進 audit 單筆。未提交者因此看得到第一張決定之後的活動時間。這是 RED。

review context 沒有 `updated_at`。queue 與游標用 `submitted_at` 再加 request id（`correction-audit-read-service.ts:81` 與 `:109`，列表 SQL 同序）。歷史 `updated_at` 不會改排序或游標。這部分用可執行的 EVIDENCE 測試反駁，不當成 RED。

新增：`tests/admin/historical-pending-audit-red.test.ts`。預期只有 `RED audit record...` 失敗。兩條 EVIDENCE 應通過。

### POLICY_PENDING

提案人自我 reject 立即結案沒有已核准規格依據。AGENTS §11 只要求兩人獨立、提交前互不可見、分歧即拒絕。`docs/www-project-agent-spec-v0.1.md` 的雙人規則同樣沒有自我撤回。Phase 6B 設計與 HTTP 計畫只寫提案人不可 approve。`docs/admin-correction-http.md:217` 的 “any reject → rejected” 是舊實作描述，不是提案人撤回政策。既有測試 `allows proposer to reject and marks request rejected` 不能當成政策。該分支本輪不改，也不自創撤回規則。

AGY 請只跑：

```text
npx vitest run tests/admin/historical-pending-audit-red.test.ts
```

不要改產品、不要清洗資料、不要開 M2D、不要 commit。請回 RED／EVIDENCE 的通過與失敗斷言。確認 RED 後才改 pending 的讀取投影。

## M2C-R1 讀取投影修復

AGY 修前 RED：`npx vitest run tests/admin/historical-pending-audit-red.test.ts` exit 1，1 failed、2 passed。失敗斷言是 audit `updated_at` 為 `2026-06-15T11:00:00.000Z`，預期為 `submitted_at` `2026-06-15T10:00:00.000Z`。兩條 EVIDENCE 通過。

修復只在 `toAuditRecord`：`request_status === 'pending'` 時，回傳的 `updated_at` 用 `submitted_at`。已終局狀態仍回真實 `updated_at`。沒有改資料列、schema、queue 排序、review context，也沒有改提案人自我 reject。

請 AGY 重跑同一條命令。不要開 M2D，不要 commit。

## M2C-R2 修前 RED（2026-10-30）

使用者裁定：禁止提案人參與 approve 與 reject。本段只新增修前測試，不改決策產品程式。

### 最小方案與風險

服務層與 PG、in-memory repository 都要在插入 decision log、改 status、改 `updated_at`、恢復 suspended 之前拒絕提案人的兩種決定。去掉「提案人 reject 立刻終局」特例。終局只計算兩位不同且不是提案人的管理員：兩張 approve 才 `approved`，分歧或兩張 reject 才 `rejected`。歷史提案人 decision 不計入 quorum，也不改寫已經終局的舊案。盲審與 pending 的 `updated_at` 投影保持。

風險：直接呼叫 repository 若只改服務層仍會寫入。既有「提案人 reject 立即結案」測試在修復時必須改。已終局歷史案即使 quorum 含提案人，本輪也不自動重算。

### 1. 修改檔案

- `tests/admin/proposer-decision-red.test.ts`
- `tests/http/admin-proposer-decision-red.test.ts`
- `docs/launch-m2c-implementation.md`
- `docs/www-project-launch-roadmap-2026-10-29.md` 的 M2C 列

未改 decision repository、錯誤型別、HTTP 映射、F04、G6、auth、vote、schema。未改 `docs/launch-m2c-validation.md`。

### 2. 資料表

沒有新增或修改。

### 3. API

沒有改。RED 期望提案人 reject 為 403，且請求維持 pending。

### 4. 隱私與完整性

測試不寫選項聯結。尚未修復，所以提案人 reject 仍會寫 log 並可能恢復停權。

### 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

### 6. 測試或驗證

Grok 沒有執行，因此沒有實測 exit code。預期第一條命令 exit 1。PG 無 `www_test` 則 BLOCKED，不可假 PASS。

```text
npx vitest run tests/admin/proposer-decision-red.test.ts tests/http/admin-proposer-decision-red.test.ts
```

預期 RED：提案人 reject 仍寫入並終局；歷史提案人 approve 加上一位審核者 approve 會被算成 quorum。CONTROL：提案人 approve 仍拒絕且無寫入。

### 7. 剩餘風險

修復前產品仍允許提案人 reject 立即結案。已終局歷史案的重算不在本輪。

### 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

AGY 請只跑上面的命令並回各測試名稱與失敗斷言。不要改產品，不要開 M2D。確認 RED 後才做最小修正。

## M2C-R2 最小修復

AGY 修前 RED exit 1。提案人 reject 未拒絕；HTTP 回 200 而非 403。歷史提案人 approve 的 in-memory 測試假綠，因為 decisionRepo 用獨立 `decisionRows`，沒讀到 `correctionRepo.decisionLogs`。PG 會查出該列並計入 quorum。

修復：提案人的 approve 與 reject 在服務層、PG 與 in-memory 都於 decision log、狀態、`updated_at` 和停權恢復之前拋 `PROPOSER_CANNOT_APPROVE`（403）。in-memory 改讀同一份 `decisionLogs`。兩邊的終局計算都排除 `requester_admin_id`。已終局舊案不重寫。提案人 reject 立即終局特例已移除。

請 AGY 重跑：

```text
npx vitest run tests/admin/proposer-decision-red.test.ts tests/http/admin-proposer-decision-red.test.ts tests/admin/correction-decision-service.test.ts tests/http/admin-correction-routes.test.ts
```

不要開 M2D，不要 commit。

## 重驗退件修補

`tests/admin/correction-apply-service.test.ts` 的 rejected／expired／applied 案例只送了一張審核者 reject，請求仍是 pending，之後再建同欄位 title 請求就衝突。已補上 `adminCId` 的第二張 reject，讓該請求先終局。產品決策邏輯沒有再改。
