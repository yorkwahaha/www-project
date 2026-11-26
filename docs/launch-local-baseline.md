# 本地基線收據

票號：`WWW-M3-LOCAL-BASELINE-20261102`。日期：2026-11-02。

這是 dirty work tree 的一次本地檢查收據，不是發布，也不承諾全綠。作者是 Cursor Grok 4.7（w8:p4）。我不是獨立驗收者，也不是這次 `npm test`、`migrate:check`、`git diff --check` 的執行者。執行者是 AGY `w8:p3`。結果欄在 AGY 交出原始 exit 與 log 之後才填，不預先寫成通過。

## 命令是否會做正式操作

已讀 `package.json`、`vitest.config.ts`、`vitest.integration.ts`、`scripts/migrate.mjs`、`README.md`。

- `npm test` 是 `vitest run`。預設設定排除 `tests/integration/**`。它不套用 migration，也不該連正式庫。
- `npm run migrate:check` 是 `node scripts/migrate.mjs --check`。`--check` 只讀 `migrations/*.sql` 並印檔案數，不進 `applyMigrations()`，不連線、不執行 SQL。`README.md` 寫明 `npm test` 維持不碰資料庫。
- 這兩條仍不得帶 `DATABASE_URL`、`USER_AUTH_CREDENTIALS_JSON`、`ADMIN_AUTH_CREDENTIALS_JSON` 或其他真憑證。沒有這些變數時，check 本來就不會連線；有變數時也不准讓它們進入這次子程序。
- `git diff --check` 只看空白與衝突標記，不連線。
- `package.json` 沒有 `lint` script。本收據不寫 lint PASS。
- 不跑 `test:integration`、`smoke:*`、`start`、PostgreSQL 或 Docker。
- G7 當時 `npm run typecheck` 與 `npm run build` 都是 exit 0，其後產品程式沒有再改。這張基線引用那兩次結果，不重跑。

## 執行約定

工作目錄：`I:\Projects\WWW project`。只跑一次。跑的期間不改 `src/` 與 `tests/`。原始 log 請放在 `I:\WinTemp\www-m3-local-baseline-20261102\`。

| 命令 | 執行者 | exit | 數量 | log |
|---|---|---|---|---|
| `npm test` | AGY，cwd `I:\Projects\WWW project`，未帶 `DATABASE_URL` 或憑證 | 1 | 629 files：627 passed、2 failed。3148 tests：3129 passed、5 failed、14 skipped。約 11.33s | `I:\WinTemp\www-m3-local-baseline-20261102\npm-test.log` |
| `npm run migrate:check` | AGY，同上 | 0 | `migrate: 17 migration file(s) validated; SQL was not applied` | `I:\WinTemp\www-m3-local-baseline-20261102\migrate-check.log` |
| `git diff --check` | AGY，同上 | 0 | 只有既有檔 LF 將被換成 CRLF 的提示，沒有空白或衝突錯誤 | `I:\WinTemp\www-m3-local-baseline-20261102\git-diff-check.log` |
| `npm run typecheck` | 引用 G7，不重跑 | 0 | 無新輸出 | `docs/launch-grok-handoff.md` G7 段 |
| `npm run build` | 引用 G7，不重跑 | 0 | 無新輸出 | 同上 |

失敗會分成：真回歸、舊文件測試漂移、未核准的 POLICY EXPLORATION、環境失敗。未核准期待不會直接寫成產品 bug，也不會從這張基線拿掉。不把失敗改成 skip、todo 或從命令排除。

## 分類

整體不是全綠。`npm test` 失敗。`migrate:check` 與 `git diff --check` 通過。沒有 lint script，不寫 lint PASS。作者沒有重跑這三條，分類根據上述 log。

| 類別 | 結果 |
|---|---|
| 真回歸 | 沒有。`src/polls/validation.ts` 34–35 在發布時用 `Date.now()` 要求 `closes_at` 仍在未來。今天是 2026-11-02，這個檢查照規格拒絕了過期截止時間。 |
| 舊文件測試漂移 | 5 個失敗都是這個。`tests/polls/g3-poll-report.test.ts` 與 `tests/http/g3-poll-report-routes.test.ts` 把 `now` 固定成 `2026-08-23T12:00:00.000Z`，`closesAt` 是再加一天。服務有注入這個時鐘，但發布驗證不讀它，直接跟 `Date.now()` 比。案例在建立問卷時就失敗，還沒進到檢舉斷言。 |
| 未核准 POLICY EXPLORATION | 這 5 個失敗裡沒有。 |
| 環境失敗 | 沒有。migrate check 沒有連線。 |

失敗案例，全部是 `PollError: closes_at must be in the future when publishing`：

- `tests/http/g3-poll-report-routes.test.ts`：`requires auth in production and accepts an eligible report without echoing free text`；`rejects extra option fields and invalid reasons`
- `tests/polls/g3-poll-report.test.ts`：`stores a report without option fields`；`rejects incomplete profile, new accounts, creators, duplicates, and daily overflow`；`rejects invalid reason codes and overlong text`

14 個 skipped 落在既有 frontend／docs review checkpoint 檔，不是這兩支 G3 測試，也不是這次新增的 skip。

`git diff --check` 的 CRLF 提示不計入失敗。

## 最小下一票

候選只校正兩支測試的發布截止時間，產品零修改。白名單：

- `tests/http/g3-poll-report-routes.test.ts`
- `tests/polls/g3-poll-report.test.ts`

不要改 `src/polls/validation.ts`。檢舉案例若仍需要固定時鐘，保留注入的 `now`；發布用的 `closesAt` 必須晚於實際的 `Date.now()`。本票不實作。要修時先由總監放行這張白名單。

## WWW-G3-TEST-CLOCK-R1-20261102 修後

總監已放行。只改三個 seed 的 `closesAt`，改成 `new Date(Date.now() + 86_400_000)`：

- `tests/polls/g3-poll-report.test.ts` 的 `seedPoll`、`seedExtraPoll`
- `tests/http/g3-poll-report-routes.test.ts` 的 `seedReportablePoll`

固定 `now`、帳號 24 小時與每日額度時鐘、全部斷言都留著。沒有改產品驗證，沒有新增 skip 或 helper。

作者只跑這一次，cwd 是 `I:\Projects\WWW project`：

- `npx vitest run tests/polls/g3-poll-report.test.ts tests/http/g3-poll-report-routes.test.ts` → exit 0，2 files、6 tests。log：`I:\WinTemp\www-g3-test-clock-r1-20261102\author-target-tests.log`
- `git diff --check -- tests/polls/g3-poll-report.test.ts tests/http/g3-poll-report-routes.test.ts` → exit 0，log 為空：`I:\WinTemp\www-g3-test-clock-r1-20261102\author-diff-check.log`

原先 exit 1 的全庫 log 仍在 `I:\WinTemp\www-m3-local-baseline-20261102\npm-test.log`。全庫綠燈要等 AGY 另存新 log，作者不重跑全庫。

## AGENTS.md §20

1. 修改檔案：本檔、`docs/launch-grok-handoff.md`、`docs/launch-m2e-implementation.md` 的追溯界限。沒有改產品或測試。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：這張收據不連線、不讀憑證、不建立 user–option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：作者沒有重跑。AGY 的 exit 是 `git diff --check` 0、`migrate:check` 0、`npm test` 1。typecheck 與 build 只引用 G7 的 exit 0。
7. 剩餘限制：基線不是全綠。5 個失敗是測試時鐘漂移，不是產品缺陷，也沒有在本票修。D1–D4 未核准。統計計時仍是 UNKNOWN。
8. 沒有 commit，沒有 push，沒有 deploy。
