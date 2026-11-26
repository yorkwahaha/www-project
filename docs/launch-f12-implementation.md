# WWW-F12 第一階段：脆弱斷言定位

日期：2026-10-30。Writer：Grok。本階段不改測試、不改歷史文件、不改產品、schema 或 migrations。沒有重跑 M2C。沒有 commit／push／deploy。

## 證據

`migrations/` 目前有 17 個 `.sql` 檔，從 `001_phase0_schema_migrations.sql` 到 `017_g6_poll_jury.sql`。因此下面三條「長度必須是 17」的斷言，以今天的目錄來說會通過。它們脆弱的地方是：再增加任何一個 `.sql`，測試就會因為數量不等於歷史文件裡的 17 而失敗，不是因為安全契約被破壞。

脆弱斷言：

| 測試 | 行 | 斷言 |
|---|---|---|
| `tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts` | 70、76 | 目錄 `.sql` 數量是 17，且 Phase 313 文件含 `17 migration` |
| `tests/docs/phase-313-deployment-plan-dry-run-checkpoint-doc.test.ts` | 67 | 同一份歷史文件含 `17 migration` |
| `tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts` | 59–60 | 目錄數量是 17，且 Phase 316A 文件含 `**17**` |
| `tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts` | 70–71 | 目錄數量是 17，且 Phase 316B 文件含 `**17**` |

`tests/backend/phase-188r-...test.ts:142` 只要求 migration 數量大於 0，不是本項的脆弱斷言。

## 要保留的安全契約

這些斷言檢查的是行為或歷史文件裡的安全句子，不是檔案總數。後續修整不得刪除或整批 skip。

Phase 313 測試與文件測試保留：

- migrate 腳本含 `DATABASE_URL` 與 `schema_migrations`
- smoke 含 `/home/feed`、`public-mvp-home.js`、`vote-by-index`
- 歷史文件仍含 `Raw Option Linkage Ban`、`Official Vote transaction order`、`eligibility-before-option-resolve`、`Registration no auto-login`、`Set-Cookie`、`/users/me`、`birth_year_month`、`residential_region`
- `scripts/` 沒有以 deploy 開頭的檔案
- 文件含 `no deploy scripts`、`Never commit`

Phase 316A 保留：沒有 deploy 腳本；`createProductionCredentialVerifierFromEnv` 與 `loginSession: trustedCredentialVerifier` 仍在。歷史文件裡的 `**17**` 是該階段快照，留在文件裡，但不用它要求之後的目錄永遠是 17。

Phase 316B 保留：`planning only`、`No runtime behavior is changed`、`Raw Option Linkage Ban`、`result visibility`、`Official Vote transaction order`、`vote-by-index eligibility-before-option-resolve`、`Registration no auto-login`、`/users/me`，以及 `castOfficialVote` 與 `BEGIN`。

## 最小修整（AGY 已接受範圍驗收）

AGY 已確認四個測試檔與 13 項現況通過，並接受此次修整。即時目錄不再要求正好 17 個 `.sql`。歷史文件裡的 `17 migration` 與 `**17**` 仍要出現。安全契約沒有刪、沒有 skip。

三個前端測試改為：既有 001 到 017 的檔名都必須存在，且 `.sql` 數量可以大於這 17 個。沒有新增 migration 來製造測試。`tests/docs/phase-313-deployment-plan-dry-run-checkpoint-doc.test.ts` 只檢查歷史快照文字，沒有改。

未驗收前，已 scoped 的 PASS_SCOPED 仍是 F01、F02、F03、F08、F09、F10，共 6／12＝50%。這不是整體發布完成率。

## 1. 修改檔案

- `docs/launch-f12-implementation.md`
- `docs/launch-m2d-policy-proposal.md`
- `docs/www-project-launch-roadmap-2026-10-29.md`

## 2. 資料表

沒有新增或修改。

## 3. API

沒有新增或修改。

## 4. 隱私與完整性

沒有改投票、雙人審或選項連結。安全契約只被列出來，尚未改測試。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

Grok 沒有自行重跑。AGY 已獨立複驗並接受 F12 範圍驗收。即時數量鎖不再等於 17；歷史快照文字與安全契約保留。這次驗收後，已 scoped 的 PASS_SCOPED 為 F01、F02、F03、F08、F09、F10、F12，共 7／12，約 58%。這不是整體發布完成率。

## 7. 剩餘風險

這三條數量斷言今天是綠的。下一個 migration 會讓它們以錯誤理由失敗。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4

請獨立確認上述四個測試的失敗原因是「目錄數量被綁成 17」，而不是安全句子已失效。今天目錄剛好是 17，所以預期這些測試目前通過。不要改測試、不要改歷史文件、不要跑 M2C、不要 commit。確認後 Grok 才做最小修整。
