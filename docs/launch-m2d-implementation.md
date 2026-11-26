# WWW-M2D／F04 第一階段：規格核對

日期：2026-10-30。Writer：Grok。產品程式凍結。沒有跑 M2C 套件，沒有 commit／push／deploy。

M2C-R2 維持 PASS_SCOPED，依據 AGY 111 tests／type／build。真 PG BLOCKED。已終局歷史案未改寫。這不是發布驗收。

## 核對結果

| 項目 | 明文 | 現況 stub | 判定 |
|---|---|---|---|
| 提交時鎖定 | `AGENTS.md:238`；`docs/www-project-agent-spec-v0.1.md:471`、`:1213`、`:1241` | `src/admin/spread-score-stub.ts:12-17` 在建立時寫入 `spread_score_at_submit = 0`、`requires_dual_admin = true`、`spread_score_locked_until = submitted_at + 24h`。呼叫點：`src/admin/correction-service.ts:56-69`、`src/admin/suspended-correction-service.ts:60-74` | 有鎖定欄位。沒有依輸入計算的分數 |
| 逾 24h 重算 | `AGENTS.md:239`；spec `:472`、`:1216`、`:1242` | apply 讀得到欄位（`src/admin/correction-apply-repository.ts:57`、`105-114` 只處理 `valid_until`），沒有比較 `spread_score_locked_until`，也沒有重算函式 | 義務明文，可觀察的重算結果不明文 |
| pre-apply guard | `AGENTS.md:240`；spec `:1215`、`:1243` | 套用前有核准、形狀、到期、資格與 typo 檢查；沒有 Spread Score 守門 | 名稱明文，守門內容不明文 |
| 高分必須雙人 | `AGENTS.md:241`；spec `:474`、`:1214`、`:1244`、`:1256` | stub 恆 `requiresDualAdmin: true`（`spread-score-stub.ts:15`） | 門檻數字不明文。現況沒有單人放行 |
| 7 日有效 | spec `:465`、`:473`、`:1217` | stub `validUntil = submitted_at + 7d`（`spread-score-stub.ts:3`、`:17`）；過期會拒絕套用 | 已實作，不是本階段 RED |
| 輸入來源 | spec `:1226-1237` 寫 may include：official vote bucket、poll age、report status、suspended status、category risk、creator trust status、participation spread bucket、`correction_target_field` | 沒有讀這些來源 | 沒有公式、權重或桶界。SPEC_BLOCKED |
| 失敗處置 | 規格沒有寫重算失敗時拒絕、沿用舊分或略過 | 不適用 | SPEC_BLOCKED |
| 選項文字較高風險 | spec `:1245` | F02 已拒絕 `option_text` 寫入 | 沒有可套用的分數差。SPEC_BLOCKED |
| 不得用於投票前排名 | `AGENTS.md:243`；spec `:1246` | 公開 feed 不讀 Spread Score | 維持，不在本階段改排名 |

## SPEC_BLOCKED

以下沒有明文，本階段不臆造、不新增採集、不寫 RED 斷言：

- 分數公式與任一輸入的權重
- 「高」的數字門檻
- 重算後要寫回哪個欄位，或鎖定時間是否順延
- 重算失敗、輸入不足時是拒絕套用、沿用舊分，還是維持雙人
- official vote bucket、participation spread bucket 的桶界

因此沒有新增 RED 測試。把「逾 24h 必須拒絕套用」或「分數應變成某個數」寫進斷言，就是在規格之外自創處置。

## 白名單（主持放行後才可改）

只在公式與失敗處置補成明文之後：

- `src/admin/spread-score-stub.ts`
- 套用前守門的呼叫點：`src/admin/correction-apply-repository.ts`、`src/admin/in-memory-correction-apply-repository.ts`、`src/admin/suspended-correction-repository.ts`、`src/admin/in-memory-suspended-correction-repository.ts`
- 直接對應的 admin apply 測試與本文件

不開：vote、auth、G6、schema、結果門檻、排名、選項與身分的連結、新依賴。`requires_dual_admin` 不得改成 false。

## 風險

現況恆雙人，比未知門檻保守。放行時若用低分關掉雙人，就會降低目前的雙人審核。重算若讀取逐票選項，會碰到 Raw Option Linkage Ban。`option_text` 不得藉風險分數重新打開寫入。

## 1. 修改檔案

- `docs/launch-m2d-implementation.md`
- `docs/www-project-launch-roadmap-2026-10-29.md` 的 M2C、M2D 列

## 2. 資料表

沒有新增或修改。

## 3. API

沒有新增或修改。

## 4. 隱私與完整性

沒有新增分數輸入，也沒有把選項連結到身分。雙人審核沒有降低。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

沒有新增測試，也沒有重跑 M2C。無 exit code。

## 7. 剩餘風險

24h 重算與 pre-apply guard 仍未實作。在 SPEC_BLOCKED 解除前不能寫產品修復。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4

請核對本文件的規格行號與 SPEC_BLOCKED，不要跑 M2C，不要改產品，不要開修復，不要 commit。若認為某條明文已足夠寫成不臆造數值的 RED，請指出檔案與行號。
