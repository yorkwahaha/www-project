# WWW-M2B 實作交付（F02）

日期：2026-10-30。Writer：Grok。M2A 的 PASS_SCOPED 不是發布通過。本批未執行測試、未碰資料庫、未 commit／push／deploy。

## 方案與風險

`option_text` 的寫入在共用守門直接拒絕，不只擋 HTTP。新建走 `prepareCorrectionRequestFields`，正式與停權建立都呼叫它。套用走 `assertApplyTargetShape`，PostgreSQL 的一般與停權 apply 都先經過它，失敗會回滾，不會改內容、狀態、公告或 log。`applyTargetTextUpdate` 不再發出選項 UPDATE。in-memory 一般 apply 的本地 `assertApplyTargetShape` 改呼叫同一個守門。兩條 in-memory 的目標更新在寫入前也會拒絕。

錯誤固定為 `CORRECTION_VALIDATION`／`option text corrections are not allowed`，不含選項原文或 id。title 與 description 的 typo 校正和權限沒有改。schema、既有列與 read API 保留。歷史 approved 請求用 fixture 放進測試，不經已封鎖的 create。

風險：已存在的 `option_text` 請求無法再套用，問卷維持原狀態。停權中的 `correction_pending` 不會被這次拒絕復活。讀取歷史校正仍會看到當初存下的欄位。

## 基線差異

原本 `assertApplyTargetShape`、`assertValidCorrectionTargetId` 與兩條 in-memory 更新都允許帶 id 的 `option_text` 寫入。現在這些寫入入口改為拒絕。`UPDATE poll_options SET option_text` 已從套用 helper 移除。

## 已修改

- `src/admin/typo-guard.ts`
- `src/admin/correction-request-fields.ts`
- `src/admin/correction-apply-target.ts`
- `src/admin/in-memory-correction-apply-repository.ts`
- `src/admin/in-memory-suspended-correction-repository.ts`
- `tests/admin/typo-guard.test.ts`
- `tests/admin/correction-service.test.ts`
- `tests/admin/correction-apply-service.test.ts`
- `tests/admin/suspended-correction-service.test.ts`
- `tests/admin/option-text-correction-blocked.test.ts`
- `tests/http/admin-correction-routes.test.ts`
- `tests/integration/correction-request.pg.test.ts`
- `docs/launch-m2b-implementation.md`

未改 HTTP adapter、admin 前端、F03、F04、排名、投票、G6、schema、package／lock、歷史文件、主 Roadmap。M1／M2A 檔案沒有再改。

## 已測試

Grok 沒有執行測試。建議 AGY 先跑不連庫的命令：

```text
npx vitest run tests/admin/typo-guard.test.ts tests/admin/option-text-correction-blocked.test.ts tests/admin/correction-service.test.ts tests/admin/correction-apply-service.test.ts tests/admin/suspended-correction-service.test.ts tests/http/admin-correction-routes.test.ts
```

整合測試會使用專案既有的隔離測試庫，不是正式庫：

```text
npx vitest run tests/integration/correction-request.pg.test.ts
```

## 1. 修改檔案

見「已修改」。

## 2. 資料表

沒有新增、刪除或改欄位。

## 3. API

`option_text` 的建立與套用回 400 `CORRECTION_VALIDATION`。title／description 契約不變。既有請求的讀取 API 仍可回傳歷史欄位。

## 4. 隱私與完整性

拒絕不會寫選項、不會改問卷狀態、不會新增公告或校正 log。錯誤句子不含選項原文或 id。投票與排名沒有動。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

本輪沒有跑。命令見「已測試」。

## 7. 剩餘風險

歷史 `option_text` 請求會一直停在原狀態，直到另有明示的純錯字規格。本批沒有提供遷移或批次結案。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4 的驗證要求

請依 WWW-M2B 驗證 `docs/launch-m2b-implementation.md`。不要改產品程式，不要跑全庫或瀏覽器，不要碰正式資料庫。通過只回驗證證據，不要宣告上架通過，也不要開 M2C。若退件，指出命令、exit code 與失敗斷言。

## R1 退件與修前 RED（2026-10-30）

Codex 退回 WWW-M2B-R1。初驗 203 tests PASS 只覆蓋未過期的 `option_text` 拒絕。已核准且 `valid_until` 早於 `appliedAt` 時，四條套用路徑都先寫過期狀態並提交，之後才到 `assertApplyTargetShape`：

- normal PG：`src/admin/correction-apply-repository.ts` 先 `UPDATE expired` 並 `COMMIT`
- suspended PG：`src/admin/suspended-correction-repository.ts` 先把請求改過期、把 `correction_pending` 恢復成 `suspended`，並 `COMMIT`
- 兩條 in-memory 同樣先改狀態再守門

因此過期的 approved `option_text` 仍有狀態副作用。title／description 的過期行為要保留。本段只新增回歸，產品程式凍結，尚未修復。

新增：

- `tests/admin/option-text-expiry-gate.test.ts`
- `tests/integration/option-text-historical-apply.pg.test.ts`

預期修前 RED 只有名稱以 `RED` 開頭的四條：兩條 in-memory、兩條 PG。它們要求 `CorrectionValidationError`，請求維持 `approved`，選項文字不變，沒有 log／公告；停權路徑的問卷維持 `correction_pending`。名稱以 `CONTROL` 開頭的 title 過期對照，以及未過期 `option_text`，修前應仍通過。

AGY 請只跑：

```text
npx vitest run tests/admin/option-text-expiry-gate.test.ts
npx vitest run --config vitest.integration.ts tests/integration/option-text-historical-apply.pg.test.ts
```

不要用未帶 `--config vitest.integration.ts` 的命令宣稱 PG 已測。預設 Vitest 設定排除 integration。隔離測試庫不足時，PG 案例標待驗，不要改產品程式。確認 RED 後 Grok 才做最小修復。

## R1 最小修復（2026-10-30）

AGY 修前 RED：`npx vitest run tests/admin/option-text-expiry-gate.test.ts` exit 1。兩條 RED 拋出 `CorrectionExpiredError` 而不是 `CorrectionValidationError`。CONTROL 與未過期通過。PG 整合因沒有本地 `www_test` 隔離庫，列 BLOCKED 待驗。

修復只把 `assertApplyTargetShape` 移到過期狀態寫入之前。不存在、已套用、非 approved 仍先檢查。停權路徑仍先確認問卷是 `correction_pending`。title／description 過期後仍寫 `expired`；停權 title 仍恢復 `suspended`。

改動檔：

- `src/admin/correction-apply-repository.ts`
- `src/admin/suspended-correction-repository.ts`
- `src/admin/in-memory-correction-apply-repository.ts`
- `src/admin/in-memory-suspended-correction-repository.ts`

Grok 沒有跑測試。請 AGY 重跑同一組命令。PG 仍須 `--config vitest.integration.ts`。隔離庫不足維持待驗，不要用預設 Vitest 命令代替。
