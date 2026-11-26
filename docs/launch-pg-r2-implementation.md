# WWW-PG-R2

日期：2026-10-30。Writer：Grok。只新增既有整合測試裡的真 PG 案例，沒有改產品。沒有執行測試，沒有 commit／push／deploy。

## 案例

全部走 `createPgCorrectionDecisionRepository.submitCorrectionDecisionAtomic`，不是 service mock。

1. 一般問卷：提案人直接 approve，以及直接 reject。兩次都拒絕。decision log 筆數、請求 status、`updated_at`、問卷 status 與呼叫前相同。
2. 停權校正已進入 `correction_pending`：提案人直接 approve，以及直接 reject。兩次都拒絕。上述四項完全不變，問卷維持 `correction_pending`。
3. 歷史提案人 approve 已寫在 log：第一位合格管理員 approve 後仍 pending，且 `updated_at` 不變。第二位合格管理員 approve 後才 `approved`。log 共 3 筆。
4. 歷史提案人 reject 已寫在 log：第一位合格管理員 approve 後仍 pending。第二位合格管理員 reject 後，依這兩位的分歧結果為 `rejected`。提案人那筆不把第一位直接終結。

分頁順序與盲審斷言不在本檔。沒有為了舊測試去改產品。

## 1. 修改檔案

- `tests/integration/dual-decision-independent.pg.test.ts`
- `docs/launch-pg-r2-implementation.md`
- `docs/launch-grok-handoff.md`
- `docs/launch-m2d-policy-proposal.md` 只把缺資料行為改列待裁定

## 2. 資料表

沒有新增或修改。

## 3. API

沒有新增或修改。

## 4. 隱私與完整性

案例不把選項連到身分。提案人路徑預期沒有任何狀態寫入。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

Grok 沒有執行。請 AGY 用同一專屬隔離庫跑：

```text
npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts
```

失敗先回報，不要改產品。

## 7. 剩餘風險

既有檔內還有先前的並行與第一張 reject 案例。本批只新增上述四組。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。
