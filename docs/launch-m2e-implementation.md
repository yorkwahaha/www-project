# WWW-M2E／F05、F06 實作與盤點規格書

日期：2026-10-31。Writer：AGY（接手 Grok）。
說明：本文件保留 Grok 原生 F05 交易斷點分析與未實作方案（F05 仍凍結），並於第 10 節附錄 AGY 負責之 M2E-A／F06 最小實作完成報告。M2D／F04（Spread Score）仍凍結於 SPEC_BLOCKED。

主持已接受 PG-R2：六支治理 PG 套件 26／26，typecheck 與 build 通過。已 scoped 仍是 7／12，約 58%。那是範圍修補數，不是發布完成率。

沒有啟停容器，沒有跑 PG，沒有 commit／push／deploy。

行號是 2026-10-30 的工作樹。Roadmap 原引的 `jury.ts` 102、111，`service.ts` 535、562，`poll-jury.js` 165 仍落在同一段。

## 1. 對照已核准規則後維持的行為

社群治理規則 v1 與 roadmap M0、F05、F06 已寫明、本階段不改的行為：

- 同一題、同一理由累計 5 名獨立檢舉人才開案。`JURY_REPORT_OPEN_THRESHOLD` 在 `src/polls/jury.ts` 12，值為 5。
- 席次 7 人。`JURY_SEAT_COUNT` 在 `jury.ts` 10。不足 7 人直接返回，不開案、不寫公開事件。這是規則，不是故障。`jury.ts` 58–60，測試 `tests/polls/g6-poll-jury.test.ts` 93–97 與 190–198。
- 5 票 `uphold` 才算成立。`JURY_UPHOLD_QUORUM` 在 `jury.ts` 11。不足則 `rejected`。
- 每日檢舉上限 5 次。`POLL_REPORT_DAILY_LIMIT` 在 `src/polls/service.ts` 131。改這條與席次資格競態屬於 F07，不在本白名單。
- 第二輪只在第一輪 `upheld` 之後開。`jury.ts` 111–119。第一輪未達 5 票時不開第二輪，並寫公開 `rejected`。測試 131–149。
- 第一輪 `upheld` 不寫公開事件。公開 `upheld` 只在第二輪完成後寫入。測試 152–187。
- 第二輪坐不滿 7 人時，沒有第二輪列，也沒有公開 `upheld`。測試 190–198。
- 結案不改問卷狀態、不改計數器、不改內容。`completeJuryCase` 只更新 `poll_jury_cases`，並在同一交易寫入既有公開事件。`src/polls/repository.ts` 731–766。
- 公開事件欄位維持問卷 id、規則代碼、動作、時間、是否緊急權。`src/governance/repository.ts` 8–17。不含檢舉人、陪審員、票數、選項、風險分數。
- 正式投票交易從 `repository.ts` 225 的 `BEGIN` 起。治理寫入留在自己的交易，不併入這條。

既有冪等鍵，足夠支撐下面的恢復設計，不必加表或加欄：

- `poll_reports` 的 `(poll_id, reporter_id)`，`migrations/014_g3_poll_reports.sql` 24。
- `poll_jury_cases` 的 `(poll_id, reason_code, round)`，`migrations/017_g6_poll_jury.sql` 29。
- `poll_jury_seats` 與 `poll_jury_judgments` 的主鍵都是 `(case_id, user_id)`，017 的 36 與 44。
- `completeJuryCase` 只更新 `status = 'open'` 的列。第二個呼叫得到 `false`。`repository.ts` 741–753。

`createJuryCase` 已是一個交易：插入案與全部席次，失敗整段回滾。`repository.ts` 598–635。`maybeOpenJuryCase` 已吞掉 23505。`jury.ts` 69–72。這兩個內部交易本身不是斷點。斷點在它們前後的自動提交。

## 2. 交易斷點（F05 尚未實作）

### 2.1 檢舉已提交，開案還沒跑

`insertPollReport` 是單次 `pool.query`，沒有自己的 `BEGIN`。`repository.ts` 469–494。`service.ts` 535–548 提交檢舉後，才在 549 呼叫 `maybeOpenJuryCase`。

程序停在這兩步之間，或開案丟出非 23505 的錯誤時：第五筆檢舉已在，案可能不在。同一人再送會撞上唯一鍵，`service.ts` 543–547 拋出 `PollReportDuplicateError`，函式在呼叫開案之前返回。沒有別的排程會補開。

之後若有另一人對同一理由再檢舉成功，現行程式會再呼叫 `maybeOpenJuryCase`。補得上的是「還有下一筆同一理由檢舉」或「第五個人再試一次」這兩條。兩條都沒發生時，達標的案會停在未開。

這和「當時不足 7 人所以不開案」不同。不足 7 人是開案函式跑完後的正常返回。斷點是開案函式沒跑完，而且當時已有 7 名合格的人。

### 2.2 判定已寫入，結案還沒跑

`insertJuryJudgment` 也是單次自動提交。`repository.ts` 676–689。`service.ts` 583–594 寫入後，才在 596 呼叫 `resolveJuryCaseIfComplete`。

第七張判定已在、結案沒跑時：案仍是 `open`，沒有公開事件，沒有第二輪。同一人再送撞上 `(case_id, user_id)`，`service.ts` 591–593 拋出 `JuryJudgmentDuplicateError`，不會再呼叫結案。席次只有 7，沒有第八個人會來觸發結案。

### 2.3 第一輪已結案，第二輪開案在交易外

`completeJuryCase` 在 `repository.ts` 758 提交。第一輪 `upheld` 的公開事件是空的，`jury.ts` 92–101。提交成功後，`jury.ts` 111–119 才呼叫第二輪 `maybeOpenJuryCase`。

停在這兩步之間的結果：第一輪已是 `completed`／`upheld`，沒有公開事件，沒有第二輪列。列的形狀與「第二輪坐不滿 7 人」相同。測試 190–198 鎖定的就是後者。

並行時，兩位陪審都看到 7 張判定，都會呼叫 `completeJuryCase`。勝出的那個把 `open` 改成 `completed`。落敗者在 `repository.ts` 751–753 得到 0 列，`jury.ts` 108–110 直接返回，不會代開第二輪。勝出者若在 112 之前停住，第二輪沒有人補。

結案與公開事件已經在同一個交易裡。修復要保住這段，並把第二輪的嘗試放進同一個提交，而不是把公開事件拆出去。

### 2.4 相鄰、本階段不修

`service.ts` 527–533 先數當日檢舉再插入。`jury.ts` 56–68 先讀合格名單，`repository.ts` 620–626 再插席次，中間沒有鎖。這是 F07。本設計在結案交易裡用同一個 client 重讀合格名單，縮短第二輪那一次的空窗。它不對 `poll_vote_tokens` 或 `polls` 加 `FOR UPDATE`，也不把 F07 算進本白名單。

## 3. 核心待審設計（WWW-F05-A 方案閉合，產品程式暫不修改）

本節為 WWW-F05-A 治理短交易閉合設計，依據總監與獨立驗證者（w6:p5）指示完成方案閉合，產品程式碼**暫不修改，維持 100% 凍結**：

### 3.1 檢舉短交易設計（開案原子化邊界）

- **交易邊界（Single Short Transaction）**：
  - `BEGIN;`
  - `SET LOCAL lock_timeout = '2000ms';`
  - `SET LOCAL statement_timeout = '3000ms';`
  - `SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text));`（以 PostgreSQL 交易級諮詢鎖鎖定該題治理域，**絕不鎖定 `polls` 或 `poll_vote_tokens` 資料列**，徹底消除與正式投票熱路徑之鎖爭用）
  - `INSERT INTO poll_reports ...;`
  - `SELECT count(*) FROM poll_reports WHERE poll_id = $1 AND reason_code = $2;`
  - 若累計檢舉 $\ge 5$：
    - `listJuryEligibleUserIds(pollId, creatorId)` 抽樣 7 名合格席位；
    - 若合格人數 $\ge 7$：
      - `INSERT INTO poll_jury_cases (poll_id, reason_code, round, status, opened_at) VALUES ($1, $2, 1, 'open', $3) ON CONFLICT (poll_id, reason_code, round) DO NOTHING RETURNING id;`
      - 若成功插入案件（`RETURNING id` 有值），批次寫入 7 名席位至 `poll_jury_seats`；
  - `COMMIT;`
- **徹底解決「3既有+2並行各數4漏開」風險**：
  - 交易級諮詢鎖 `pg_advisory_xact_lock` 強制將同一問卷之檢舉寫入、達標計數與開案判定序列化；
  - 即使兩筆檢舉完全並行抵達，交易 A 先獲鎖計數為 4（未達 5）後提交釋鎖；交易 B 隨後獲鎖計數必為 5，並原子觸發抽樣與開案；絕無兩者皆數 4 漏開之可能。
- **徹底解決「同題跨理由並行抽樣重複席次」風險**：
  - 同一題所有檢舉開案皆由同題諮詢鎖序列化；理由 A 達標開案時，其 7 個席位已於交易中插入 `poll_jury_seats` 並提交；
  - 隨後理由 B 獲鎖開案時，其呼叫之 `listJuryEligibleUserIds` 具有 `NOT EXISTS (SELECT 1 FROM poll_jury_seats s INNER JOIN poll_jury_cases c ON c.id = s.case_id WHERE c.poll_id = $1 AND s.user_id = u.id)`，能即時看見理由 A 已佔用之席位並嚴格排除，席位交集必為 0。
- **錯誤回滾與重試保證**：
  - 若開案過程中發生異常（如席位插入失敗），整段交易執行 `ROLLBACK`；第 5 筆檢舉同步回滾（資料庫維持 4 筆檢舉），不留下無案件之孤兒檢舉；
  - 當第 5 筆檢舉者重試時，不會撞上唯一鍵違規（不拋 `PollReportDuplicateError`），而是乾淨寫入第 5 筆檢舉並成功觸發開案；
  - 重複檢舉（duplicate）絕不補跑開案（撤回舊 duplicate 補跑提案）。

### 3.2 判定與結案短交易設計（結案原子化邊界）

- **交易邊界（Single Short Transaction）**：
  - `BEGIN;`
  - `SET LOCAL lock_timeout = '2000ms';`
  - `SET LOCAL statement_timeout = '3000ms';`
  - `SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text));`（同題治理諮詢鎖，確保第二輪抽樣與同題其他理由第一輪抽樣互斥）
  - `SELECT * FROM poll_jury_cases WHERE id = $2 FOR UPDATE;`（鎖定案件列，防止並行結案競態）
  - 確認案件狀態為 `status = 'open'`，否則拋出已結案錯誤；
  - `INSERT INTO poll_jury_judgments (case_id, user_id, judgment, submitted_at) VALUES ($2, $3, $4, $5);`
  - `SELECT judgment FROM poll_jury_judgments WHERE case_id = $2;`
  - 若判定數達 7 票：
    - 計算 uphold 票數（$\ge 5$ 票為 `upheld`，否則為 `rejected`）；
    - `UPDATE poll_jury_cases SET status = 'completed', outcome = $3, completed_at = $4 WHERE id = $2 AND status = 'open';`
    - 若為拒絕或第二輪：`INSERT INTO public_governance_events ...;`
    - 若為第一輪且 `upheld`：
      - 同一 client 調用 `listJuryEligibleUserIds` 重新抽樣；
      - 若合格人數 $\ge 7$：
        - `INSERT INTO poll_jury_cases (poll_id, reason_code, round, status, opened_at) VALUES ($1, $2, 2, 'open', $3) ON CONFLICT (poll_id, reason_code, round) DO NOTHING RETURNING id;`
        - 批次寫入第二輪 7 名新席位至 `poll_jury_seats`；
      - 若合格人數 $< 7$：
        - 依規則提交第一輪結案，不開第二輪，不寫公開事件，維持既有終局契約，不改終局；
  - `COMMIT;`
- **非預期錯誤回滾保證**：
  - 若第七張判定結案失敗（如更新或事件寫入異常），整段交易 `ROLLBACK`；第七張判定同步回滾（資料庫維持 6 張判定），案件維持 `open`；使用者重試時不拋 `JuryJudgmentDuplicateError`，而能乾淨重新結案並寫入公開事件；
  - 若第二輪開案過程發生資料庫異常（如席位插入失敗），整段結案交易 `ROLLBACK`；第一輪維持 `open`，第七張判定與結案動作同步回滾，使用者重試時可完整重新觸發結案，絕不產生「第一輪 completed/upheld 但無第二輪」之分裂狀態。

### 3.3 鎖序與死鎖防護（Lock Ordering & Deadlock Prevention）

- **全域鎖序層級（Lock Hierarchy）**：
  1. `pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext(poll_id::text))`（治理諮詢鎖）
  2. `poll_jury_cases WHERE id = $1 FOR UPDATE`（案件列鎖）
- **零干擾正式投票熱路徑**：
  - 正式投票 `castOfficialVote`（`src/polls/repository.ts:243`）僅讀取問卷狀態與寫入分片計數器，**絕不獲取 `www_poll_jury` 諮詢鎖**，兩者完全正交；
  - 治理短交易絕不鎖定 `polls` 資料列（嚴守 §2.4 不對 `polls` 或 `poll_vote_tokens` 加 `FOR UPDATE`），杜絕治理寫入與投票寫入爭用行鎖。
- **嚴格單向獲鎖與超時防護**：
  - 嚴格遵守「先治理諮詢鎖後案件列鎖」之單向順序，絕無反向鎖定，徹底杜絕 ABBA 死鎖；
  - 所有治理交易均加上 `SET LOCAL lock_timeout = '2000ms'; SET LOCAL statement_timeout = '3000ms';`，確保獲鎖與執行等待時間嚴格有界，超時立即失敗，絕不拖垮連線池。

### 3.4 PostgreSQL 23505 交易中止防護（ON CONFLICT 最小語義）

- PostgreSQL 機制規定：若在事務塊中發生 23505 唯一鍵違規，該事務將被底層直接標記為 `aborted`（狀態碼 `25P02`），後續即便在 Node.js 中 `try/catch` 捕捉，執行 `COMMIT` 亦會被 PostgreSQL 拒絕並強制回滾。
- **解決方案**：
  - 開案一律採用原生帶語義之 `ON CONFLICT (poll_id, reason_code, round) DO NOTHING RETURNING id`，使預期中的重複開案在 SQL 層級平順吸收（回傳 0 列），不引發 23505 異常、不中止交易，保持交易健康可提交。
  - 若需於更細緻區間隔離，使用原生 SQL 保存點：
    `SAVEPOINT sp_jury_case;` -> 執行插入 -> 遇衝突 `ROLLBACK TO SAVEPOINT sp_jury_case;`。
  - 嚴格證明只吞預期的唯一鍵衝突，其他任何外鍵、檢查約束或語法錯誤皆立即觸發整體交易失敗回滾。

### 3.5 三類歷史分裂孤兒限制（未閉合宣告）

以下三類現存歷史孤兒異常狀態維持**未閉合**：
1. **已滿 7 判定未結案**：`poll_jury_cases` 為 `open` 且已有 7 張判定。
2. **第一輪成立無第二輪**：第一輪已 `completed`／`upheld` 但無第二輪案件。
3. **滿額檢舉無第一輪**：同一理由已有至少 5 筆檢舉但無第一輪案。
- 嚴格紀律：不自造恢復政策或排程（不加 cron、不加背景掃表），不自動補開不足 7 人案件，不假稱 F05 完整修復。

### 3.6 核心決策題與非目標

1. 正式投票交易與分片計數器維持完全獨立，治理寫入絕不侵入投票熱路徑。
2. 5/7/5 核心原則、TTL/shards/結果分層、F04（Spread Score）、F07、F11 嚴格維持原狀不變。

## 4. 第二輪盲審旁路（已於 F06 修復）

第二輪案只在第一輪 `upheld` 後存在。`jury.ts` 111–119。因此「這是第 2 輪」等於未提交者得知前一輪判斷。

現成通道與 F06 修復對照：

- `getJuryAssignment` 曾把 `round` 放進 200 回應。F06 對外指派結果完全移除 `round`，第一輪與第二輪鍵值嚴格同構。內部的 `JuryAssignment` 仍保留 `round`，結案邏輯才知道要不要嘗試第二輪。
- 前端 `public/frontend/poll-jury.js` 曾渲染「審議輪次：第 N 輪」。F06 徹底移除輪次文字與相關 DOM。
- 投票頁曾掛載陪審模組。F06 徹底自 `public/vote.html` 移除 `poll-jury-root`，自 `public/frontend/vote-page.js` 移除 `mountPollJury`。
- 獨立審理入口：已建立 `/jury`（待審案件清單）與 `/jury/:pollId`（獨立審理頁），受 `requirePublicVoteUserAuth` 認證保護，限本人指派席位。
- 資訊隔離與防護：審查頁只顯示問卷題目（標題、分類、合法說明）與檢舉理由；嚴格禁止顯示票數、百分比、領先選項、他人判定、案件時間；未指派席位者不顯示理由或判定表單；題目讀取失敗時顯示明確錯誤與重試途徑，禁止空白問卷審理。

## 5. 可重現失敗（靜態推導）

以下由呼叫順序推出。

失敗 A。已有 4 筆同一理由檢舉，且合格人數至少 7。第五筆 `insertPollReport` 提交後，在 `service.ts` 549 之前停下。結果是有檢舉、沒有 `poll_jury_cases`。同一人再呼叫 `submitPollReport`，得到重複檢舉，開案仍沒被呼叫。

失敗 B。已有 6 張判定。第七張 `insertJuryJudgment` 提交後，在 `service.ts` 596 之前停下。結果是 7 張判定、案仍 `open`、沒有公開事件、沒有第二輪。同一人再送得到重複判定，結案仍沒被呼叫。

失敗 C。`completeJuryCase` 已提交第一輪 `upheld`，在 `jury.ts` 112 之前停下。結果與測試 190–198 的列相同：第一輪完成、沒有公開事件、沒有第二輪。完成判定的那個人不能再送。另一位並行的落敗者已在 `jury.ts` 108 返回。

失敗 D（已於 F06 關閉）。第一輪 5 票 `upheld` 且第二輪已開。第二輪席次呼叫 `getJuryAssignment`，回應曾含 `round: 2`，投票頁曾畫出第 2 輪。F06 修復後對外不再回傳 round，且已移出投票頁。

對照組，不可當成失敗來修：合格人數少於 7 時不開案；第一輪不足 5 票 `upheld` 時公開 `rejected` 且不開第二輪；第二輪完成後才公開 `upheld`。

## 6. 白名單執行紀錄

F06 最小實作已由 AGY 接手執行並經 Codex 獨立驗收前複核，範圍嚴格限定於放行白名單：
- 產品：`src/polls/{types,service,repository,in-memory-repository}.ts`、`src/http/{poll-jury-routes,poll-routes,server}.ts`、`public/frontend/{poll-jury,jury-page,public-mvp-layout,vote-page}.js`、`public/jury.html`、`public/vote.html`。
- 測試：`tests/polls/g6-poll-jury*.ts`、`tests/http/g6-poll-jury*.ts`、`tests/frontend/g6-poll-jury*.ts`、`tests/http/g6-f06-*.ts`、`tests/frontend/g6-f06-*.ts`。
- 未碰：F04（Spread Score）、F05（短治理交易原子化，維持凍結）、F07（檢舉額度與席位鎖）、正式票交易、shards、TTL、migrations、容器與相依套件。

## 7. 故障注入驗證方案與 RED 測試記錄（WWW-F05-A）

已建立可執行故障注入測試套件 [`tests/polls/g6-f05-fault-injection-red.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g6-f05-fault-injection-red.test.ts) 與 PG 並行草案 [`tests/integration/g6-f05-pg-concurrency.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/g6-f05-pg-concurrency.pg.test.ts)。

### 7.1 現況可重現 RED 斷言結果（4 failed / 4 tests，exit 1）
1. **斷點 1（第五檢舉斷點）**：第五筆檢舉寫入後開案中斷。資料庫累計 5 筆檢舉但無案件；第五人重試時拋出 `PollReportDuplicateError`，開案函式未被呼叫，案件永久為空（斷言 `findJuryCase !== null` 失敗，實測為 `null` → RED）。
2. **斷點 2（第七判定斷點）**：第七張判定寫入後結案中斷。資料庫累計 7 張判定但案件狀態維持 `open`、無公開事件、無第二輪；第七人重試時拋出 `JuryJudgmentDuplicateError`，結案函式未被呼叫，案件永久卡在 `open`（斷言 `case.status === 'completed'` 失敗，實測為 `'open'` → RED）。
3. **斷點 3（第二輪開案失敗斷點）**：第一輪判定為 `upheld` 並結案後，第二輪抽樣開案拋出異常。第一輪案件已被標記為 `completed`／`upheld`，但第二輪案件未建立，且無公開事件，形成無後續之分裂狀態（斷言整段交易回滾使第一輪維持 `open` 失敗，實測為 `'completed'` → RED）。
4. **斷點 4（重試冪等與事件防重複）**：案件結案後重試提交判定，現行代碼回傳 `JURY_NOT_ASSIGNED`，未按冪等防護回傳重複判定錯誤，公開事件計數維持 1。

### 7.2 PostgreSQL 並行測試環境狀態
- **真實 PG 狀態**：`BLOCKED`。
- **偵測證據**：本地執行 `docker ps` 回傳 `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`；直連 `127.0.0.1:5432` 回傳 `connect ECONNREFUSED`。
- **邊界守則**：嚴格依總監與 AGENTS 紀律「記憶體或 mock 不得冒充 PG 原子性；PG 不可用就記 BLOCKED，不安裝、不改全域環境、不反覆重試 docker」。已於 `g6-f05-pg-concurrency.pg.test.ts` 宣告 `BLOCKED` 狀態。

---

## 8. 政策缺口

這些缺口維持開啟。實作不得用預設值把它們補上。

1. 第二輪未能成案、長時間未湊滿 7 張判定，以及各理由成立後的標記、可見範圍、校正或重複題導向，roadmap M0 要求另有明示規則。現行結案不改問卷、不新增動作代碼。本修復維持這樣。
2. 第一輪 `rejected` 會立刻公開，而且 `src/governance/repository.ts` 8–17 只篩 `poll.status` 為 `active` 或 `closed`，不看 `public_lifecycle_state`。收集中的 `active` 問卷因此看得到「檢舉不成立」。2026-10-29 已接受的讀法是：中間的第一輪結論對未提交者隱藏，終局依 §10 公開。程式把第一輪拒絕當成終局。規則 §7 還寫了第二次獨立抽樣、結論不一致則維持公開；拒絕這條沒有第二輪。本階段不收回這則公開事件，也不為拒絕加開第二輪。
3. F05 交易斷點後續恢復：當機之後若沒有下一筆同一理由檢舉、本人也不重試，案會停在未開或未結。不加掃表，避免把已提交的坐不滿重開。F05 仍凍結，尚未實作。
4. F07 的每日 5 次先數後插，以及讀完合格名單才插席的空窗，仍在。結案交易內的重讀不關閉 F07。
5. M2D／F04（Spread Score）的缺資料放行與查詢失敗回滾仍未裁定。分數草案維持不實作，狀態為 SPEC_BLOCKED。
6. §9 緊急隱藏與 24 小時內陪審不在這條陪審路徑。`isEmergency` 在陪審結案恆為 false。不在本批。

---

## 9. 歷史盤點（Grok 原報告存檔）

歷史盤點階段無程式修改與測試執行，失敗 A–D 為靜態推導，PG 維持專屬保留。

---

## 10. WWW-M2E-A／F06 最小實作完成報告（依據 AGENTS.md §20，已於 2026-10-31 獲 PASS_SCOPED）

（F06 R1 成果完整保留，計入 8/12 scoped 完成數；真瀏覽器與真 PG 仍 BLOCKED）

---

## 11. WWW-F05-A 治理短交易方案閉合與可執行故障注入 RED 報告（R1 修正版，依據 AGENTS.md §20）

### 1. 修改檔案（唯一 Writer：w6:p4）
- `docs/launch-m2e-implementation.md`：
  - 更新 §3（採納獨立驗證者暨暫代總監 w6:p5 指示：以 PostgreSQL 交易級諮詢鎖 `pg_advisory_xact_lock` 替代 polls 行鎖，零干擾正式投票熱路徑；統一 §3.1 與 §3.2 治理鎖序為 1. 諮詢鎖 -> 2. 案件列鎖，有界等待 2000ms/3000ms；徹底消除跨理由/跨輪次並行抽樣重複席次競態；明訂異常交易回滾與重試契約）；
  - 清理尾部重複歷史段落。
- `tests/polls/g6-f05-fault-injection-red.test.ts`：
  - 更新 Breakpoint 1：第 5 筆檢舉崩潰時原子回滾檢舉至 4 筆（現行代碼殘留 5 筆故 RED），重試不拋 duplicate 且乾淨開案；
  - 更新 Breakpoint 2：第 7 張判定崩潰時原子回滾判定至 6 張（現行代碼殘留 7 張故 RED），重試不拋 duplicate 且乾淨結案與發送公開事件；
  - 保留 Breakpoint 3：第二輪開案失敗整段回滾，第一輪維持 open 防止孤兒 completed；
  - 更新 Breakpoint 4：新增同題跨理由（`spam_or_ads` 與 `hate_or_harassment`）並行第 5 筆檢舉席位交集為 0 斷言（現行代碼並行無鎖交集為 7 故 RED）；
  - 保留 CONTROL 1（不足 7 人維持第一輪結案契約不開第二輪）與 CONTROL 2（重試不多寫公開事件）為對照組。
- `tests/integration/g6-f05-pg-concurrency.pg.test.ts`：
  - 接入 `createIntegrationPool()`、`applyMigrations()` 與真 PG 並行隔離測試邏輯；移除 `it.skipIf` 與 `expect(true).toBe(true)` 假綠；PG 未連通時真實反映為 `exit 1`（BLOCKED 狀態誠實呈現）。
- **產品代碼（`src/`、`public/`）**：**完全零修改（維持 100% 凍結）**。

### 2. 新增或修改資料表
- **無**。

### 3. 新增或修改 API
- **無**。

### 4. 隱私與完整性
- 治理短交易改用 PostgreSQL 交易級諮詢鎖 `pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext(poll_id::text))`，嚴禁鎖定 `polls` 或 `poll_vote_tokens` 資料列，徹底與正式投票交易（`castOfficialVote`）及分片計數器正交解耦，零干擾正式票熱路徑。
- 嚴格遵守「不偷偷記錄使用者選擇」、「低信任度不污染結果」、「排序不操控方向」之 MVP 三大原則與 Raw Option Linkage Ban。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 測試或驗證
- **可執行故障注入 RED 測試**：
  - 執行指令：`npx vitest run tests/polls/g6-f05-fault-injection-red.test.ts`
  - 測試結果：**4 failed / 3 passed (7 tests，exit 1)**，精準鎖定四項架構缺陷（第 5 檢舉回滾、第 7 判定回滾、第 2 輪開案回滾、跨理由並行重複席次防護），三項對照組通過。
- **PostgreSQL 並行整合環境**：
  - 執行指令：`npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts`
  - 測試結果：**exit 1**（`connect ECONNREFUSED 127.0.0.1:5432` / `Integration tests require DATABASE_URL`），真實反映本地 PG 容器未啟動之 `BLOCKED` 狀態，無假綠。
- **既有測試回歸安全檢查**：
  - 既有 10 支 G6+F06 測試維持 38/38 通過。
  - `npm run typecheck`（exit 0）
  - `npm run build`（exit 0）

### 7. 剩餘限制與歷史孤兒宣告
1. **三類歷史孤兒維持未閉合**：
   - 累計 5 檢舉但無第 1 輪案件；
   - 累計 7 判定但維持 open 未結案；
   - 第 1 輪 completed/upheld 但無第 2 輪案件。
2. **無自動恢復政策**：本方案不引入背景掃表或定時排程，不足 7 人不自動補開，不假稱 F05 完整自癒。
3. **F05-B 產品實作放行建議**：方案已在邊界、諮詢鎖序列化、投票熱路徑零爭用、跨理由重複席次排除、死鎖防止與 23505 中止防護等維度完成閉合，待獨立驗證者（w6:p5）複驗通過後，建議可放行進入 F05-B 最小產品實作。

### 8. 是否執行 commit／push
- **沒有 commit，沒有 push，沒有 deploy。**


---

## 12. WWW-F05-B / R1 實作完成報告（2026-10-31）

### 1. 修改檔案清單（嚴守檔案白名單）
- `src/polls/repository.ts`：
  - **明確 OnClient / WithClient helper 徹底移除 `isPool` 與 `db.connect` 誤判**：
    - 將所有底層資料庫讀寫函式重構為明確接受 `PgClientQueryable = Pool | PoolClient` 之 helper 函式，並明確拆出與導出 `createJuryCaseOnClient(client, input)`、`completeJuryCaseOnClient(client, caseId, outcome, completedAt, governanceEvent?)` 與 `insertPublicGovernanceEventOnClient(client, input)`；
    - 完全移除 `Queryable` 與 `isPool` 啟發式型別判斷，徹底消除對 `'totalCount' in db` 或 `db.connect` 之脆弱猜測；
    - 交易內 repository（`createPgGovernanceTxRepository`）直接將操作對齊傳入之 `client: PoolClient` 呼叫 `*OnClient`，內部絕對不執行 `.connect()`、`BEGIN`、`COMMIT` 或 `client.release()`；
    - 頂層 Pool repository（`createPgPollRepository`）在獨立呼叫 `createJuryCase` 或 `completeJuryCase` 時，始負責自主透過 `pool.connect()` 開啟事務、執行 `BEGIN/COMMIT` 並於 `finally` 呼叫 `client.release()`。
  - **諮詢鎖與交易邊界健全化**：
    - `withGovernanceTransaction`：使用 PostgreSQL 交易級專屬諮詢鎖 `SELECT pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))`，設置 `SET LOCAL lock_timeout = '2000ms'` 與 `SET LOCAL statement_timeout = '3000ms'`；
    - 於 `finally` 區塊保證釋放連線（`client.release()`），遇異常精準 `ROLLBACK`。
- `src/polls/in-memory-repository.ts`：
  - 導出 `InMemoryPollRepository` 類型，消除型別隱式 any；
  - 實作每 `pollId` 專屬之 FIFO 非同步互斥鎖（`withPollGovernanceLock`）；
  - 實作 `withGovernanceTransaction` 快照與回滾機制（涵蓋 `pollReports`、`juryCases`、`jurySeats`、`juryJudgments`、`publicGovernanceEvents`）；
  - 更新 `createJuryCase` 遇 `(poll_id, reason_code, round)` 衝突時回傳既有案件而不拋 `23505`，對齊 PostgreSQL `ON CONFLICT DO NOTHING` 語義。
- `src/polls/service.ts`：
  - `submitPollReport` 與 `submitJuryJudgment` 完整包覆於 `repository.withGovernanceTransaction`（含 `withLocalPollGovernanceMutex` 後備鎖機制），顯式標註回傳型別。
- `tests/polls/g6-f05-fault-injection-red.test.ts`：
  - 保持既有 Breakpoint 1..4 與 CONTROL 1..3 斷言強度，全數維持 **GREEN**；
  - 保留 `CONCURRENCY: 3 existing + 2 concurrent reports` 測試；
  - **補齊 Fake PG Adapter 單一交易、鎖序與 release 測試（5 支新測試，共 13/13 通過）**：
    1. `FakePgClient.connect` 交易內呼叫主動拋錯防禦（`PoolClient.connect must never be called on an active transaction client`）；
    2. `submitPollReport` 驗證單一連線（`connectCalls === 1`）、嚴格鎖序（`BEGIN` -> `SET LOCAL` -> `pg_advisory_xact_lock` -> `ON CONFLICT DO NOTHING` 開案 -> `COMMIT`）與連線單一釋放（`client.released === true && releaseCalls === 1`）；
    3. `submitJuryJudgment` 驗證單一連線、二級鎖序（`pg_advisory_xact_lock` 先取，案件列 `FOR UPDATE OF c` 後取）與連線單一釋放；
    4. 異常路徑驗證失敗時執行 `ROLLBACK` 並於 `finally` 確實單一釋放連線；
    5. Standalone 呼叫驗證獨立管理連線與釋放。
    - 該測試檔共計 **13/13 通過**。
- `tests/integration/g6-f05-pg-concurrency.pg.test.ts`：
  - **修復 PG fixture 配置**：修正 `addOfficialUser` 簽章與實作，傳入頂層測試 `pool` 並透過 `setUserTrustLevel(pool, userId, 'official')` 設定 `trust_level = 'official'`、補齊預設 `birth_year_month` / `residential_region` 以及將 `created_at` 設為過去時間滿足帳號年齡要求；
  - CONCURRENCY 1 & 2 端到端呼叫 `pollService.submitPollReport`；修復 `SET LOCAL` 單引號語法；
  - 本地環境無 DATABASE_URL 時維持誠實 exit 1 (BLOCKED)。
- `docs/launch-m2e-implementation.md`：新增 Section 12 交付報告。
- **嚴格禁止越界**：零修改 `docs/launch-m2e-validation.md`、`docs/www-project-launch-roadmap-2026-10-29.md`、正式投票 `castOfficialVote`、分片計數器、TTL、F04、F11、migrations。

### 2. 新增或修改資料表
- **無**（維持 0 migration，不更動資料庫結構）。

### 3. 新增或修改 API
- **無**（僅後端 service 與 repository 內部治理交易協調實作，外部 HTTP API 與路由契約完全不變）。

### 4. 隱私與完整性
- 治理短交易使用 PostgreSQL 諮詢鎖 `pg_advisory_xact_lock(hashtext('www_poll_jury'), hashtext($1::text))`，完全不對 `polls`、`poll_vote_tokens` 或分片投票計數器加鎖，與正式投票熱路徑（`castOfficialVote`）完全解耦、零爭用。
- 嚴格遵守 MVP 三大原則與 Raw Option Linkage Ban：陪審治理流程不儲存、不讀取、不關聯任何使用者投票選項與 Token。
- 跨理由並行抽樣時，透過諮詢鎖嚴格序列化，第二個案件抽樣於第一個案件席次提交後執行，NOT EXISTS 防護確保 0 重複席位。
- 第二輪開案失敗時整段回滾，第一輪維持 open，防止產生「第一輪已結案且成立、但無第二輪」之終端孤兒狀態。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 測試或驗證
- **故障注入與 Fake PG Adapter 測試**：
  - 指令：`npx vitest run tests/polls/g6-f05-fault-injection-red.test.ts`
  - 結果：**13 passed (13 tests，exit 0)**。
    - Breakpoint 1..4（原子回滾、開案、結案、席位隔離）：全數 GREEN
    - Concurrency 3+2：GREEN
    - Control 1..3（邊界與防重送）：全數 GREEN
    - Fake Adapter 1：`fakePoolClient.connect` 交易內呼叫主動拋錯防禦（GREEN）
    - Fake Adapter 2：`submitPollReport` 單一交易、鎖序、超時、`ON CONFLICT DO NOTHING` 與單一 release 驗證（GREEN）
    - Fake Adapter 3：`submitJuryJudgment` 諮詢鎖 + `FOR UPDATE OF c` 鎖序與單一 release 驗證（GREEN）
    - Fake Adapter 4：失敗回滾與連線釋放驗證（GREEN）
    - Fake Adapter 5：Standalone 連線自主管理驗證（GREEN）
- **既有 G6+F06 回歸測試**：
  - 指令：`npx vitest run tests/polls/g6-poll-jury.test.ts tests/polls/g6-poll-jury-ranking-source-guard.test.ts tests/polls/g6-poll-jury-schema-guard.test.ts tests/polls/g6-f06-assignment-red.test.ts tests/http/g6-poll-jury-routes.test.ts tests/http/g6-f06-assignment-red.test.ts tests/http/g6-f06-portal-isolation.test.ts tests/frontend/g6-poll-jury.test.ts tests/frontend/g6-f06-blind-red.test.ts tests/frontend/g6-f06-portal-ui.test.ts`
  - 結果：**10 files passed, 38 passed (38 tests，exit 0)**。
- **全套 11 支單元/HTTP/前端整合回歸測試**：
  - 結果：**11 files passed, 51 passed (51 tests，exit 0)**。
- **日誌與資料脫敏安全測試**：
  - 指令：`npx vitest run tests/logging/safe-diagnostic.test.ts tests/logging/scrubber.test.ts`
  - 結果：**2 files passed, 10 passed (10 tests，exit 0)**。
- **導覽與回歸測試**：
  - 指令：`npx vitest run tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts tests/polls/home-feed-leading-option.test.ts`
  - 結果：**4 files passed, 16 passed (16 tests，exit 0)**。
- **PostgreSQL Concurrency 整合測試**：
  - 指令：`npx vitest run --config vitest.integration.ts tests/integration/g6-f05-pg-concurrency.pg.test.ts`
  - 結果：**exit 1**（誠實呈現本機環境未掛載 DATABASE_URL 之 BLOCKED 狀態，不偽造通行證）。
- **靜態型別與專案建置**：
  - 指令：`npm run typecheck` -> **exit 0**
  - 指令：`npm run build` -> **exit 0**

### 7. 剩餘風險與 TODO
1. 三類歷史孤兒（現存累計 5 檢舉無第 1 輪、現存 7 判定未結案、現存第 1 輪 completed/upheld 無第 2 輪）維持未閉合聲明，不引入自動後台掃描，不在 F05 偷渡修復。
2. 真實 PostgreSQL 環境與真實 Headless 瀏覽器環境因本機資源受限維持 BLOCKED，待正式整合測試環境配置。
3. scoped 總數維持 8/12，未經總監核准不擅自推進 F07。

### 8. 是否執行 commit／push
- **沒有 commit，沒有 push，沒有 deploy。**

---

## 13. WWW-F06-BROWSER-20261102 作者紀錄（2026-11-02）

作者是 Cursor Grok 4.7（w8:p4）。我不是獨立驗收者。本輪沒有修改產品或測試。

隔離 in-memory 假身分 fixture 由 `I:\WinTemp\www-f06-browser-20261102\harness.mjs` 單一行程提供，只聽 `127.0.0.1`。舊埠 `63820`–`63823` 與第一輪 `61977`–`61986` 已作廢。AGY 驗收時使用的是重啟後 pid `55668`、埠 `64278`–`64287`。測試身分沿用 `33333333-3333-4333-8333-` 序號，resolver 固定每個場景的假使用者；guest 回傳 null。沒有 cookie、正式登入、PostgreSQL 或真選票。

我讀過 AGY 的 Headless Chrome CDP 證據後，同意七項場景在這個有界 fixture 上通過：本人清單可進審理、兩輪審理 DOM 與指派鍵沒有輪次或前輪判斷、非席次與 guest 沒有判定表單、投票頁沒有陪審表單、上下文 500 不掛表單、401 與注入的 403/404/500/斷線分流、頁內送出成功且重訪後不再有待審表單。分級是本票真瀏覽器 **PASS_VERIFIED（有界）**。scoped 維持 **8/12**，等 Codex 裁定。

證據差異已寫在 `docs/launch-grok-handoff.md`：目錄實際是 16 張 PNG、9 份 HTML 與 1 份 JSON；`409` 與治理事件空清單是腳本 fetch，不是 Chrome 畫面；故障狀態碼是 harness 注入。作者沒有重跑 typecheck、build 或既有 F06 測試。

### AGENTS.md §20

1. 修改檔案：本節與 `docs/launch-grok-handoff.md`。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：fixture 不寫投票 token，不建立 user-option 耐久聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：fixture 啟動的 `FIXTURE_READY`，以及讀取 `I:\WinTemp\www-f06-browser-20261102\evidence`。沒有瀏覽器自跑，也不把啟動時的 node fetch 當成瀏覽器 PASS。
7. 剩餘限制：F04、F05 歷史孤兒、F07 中途失格、F11 營運政策仍待決，見 handoff，本輪不實作。
8. 沒有 commit，沒有 push，沒有 deploy。

---

## 14. WWW-F06-BROWSER-R1-EVIDENCE 作者補證（2026-11-02）

作者是 Cursor Grok 4.7（w8:p4）。我不是獨立驗收者。沒有修改產品或專案測試。先前七項瀏覽器證據保持原檔。

Round 2 負控制維持正式 service 路徑：5 張 `uphold` 加 2 張 `reject` 讓第一輪 `upheld` 並開第二輪。產品不為這個中間結果寫公開事件。重啟後記憶體列為空，`GET /polls/335df569-08c5-4862-8558-90ec7cf0172c/governance-events` 為 200 且 `events` 為空陣列。

正控制是獨立 world `terminalRejected`。4 張 `uphold` 加 3 張 `reject` 經同一個 `submitJuryJudgment` 把第一輪結成 `rejected`。記憶體列與 HTTP 200 都有一筆 `community_report_jury` / `rejected`。沒有手工塞事件，也沒有把應公開的終局濾掉。`event_id` 只因記憶體列沒有 id，由 fixture adapter 補上。

證據檔：`I:\WinTemp\www-f06-browser-20261102\r1-evidence\governance-controls.json`。新 harness pid `12804`。這不把 F06 改成全票閉合，scoped 仍是 8/12。時間、合成 `event_id`、回應 Date、案件 id 與頁首 demo chrome 未當側通道驗完。

作者已核對 AGY 的 `r1-validation-report.json` 與兩份審理 HTML，同意本票有界 **PASS_VERIFIED**。500／404／null body／合成 `upheld` 是檢查函式的輸入。任何 `upheld` 都判負控制失敗，只適用於第二輪尚未終局；產品在第二輪真正結束時仍可公開終局 `upheld`。

### AGENTS.md §20

1. 修改檔案：本節、`docs/launch-grok-handoff.md`、TEMP harness 與 fixture。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：公開事件只有既有治理代碼，沒有 user-option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：負控制與正控制各一次 GET，皆為 HTTP 200。沒有跑全庫、typecheck 或 build。
7. 剩餘限制：DOM 結構比較與非 200 fail-closed 由 AGY 的 runner 補。F04／F05 孤兒／F07 中途失格／F11 不在本票。
8. 沒有 commit，沒有 push，沒有 deploy。

---

## 15. WWW-F06-METADATA-AUDIT-20261102 靜態欄位追溯

作者：Cursor Grok 4.7（w8:p4）。我不是獨立驗收者。本輪沒有啟服務、沒有新 fixture、沒有碰 PG、沒有跑測試，也沒有改產品。這不是瀏覽器票重做，也不把「有 ID 或 Date」直接當成洩漏。

靜態結論：已追溯的回應沒有把 `round`、`case_id`、席次 id、`opened_at` 或 `completed_at` 交給未提交的陪審員。目前這條路徑在第一輪 `upheld` 時不新增中繼公開事件，所以不能靠「清單是空的」推出自己在第幾輪。公開治理事件清單不保證永遠是空的：同一題可以已有其他理由，或更早的合法終局事件。那些終局必須照規則公開，不能為了看起來像空清單而藏起來。沒有發現要先修的具體洩漏。本輪沒有動態抓包，不把這份追溯寫成全面無側通道或動態 PASS。統計計時與 constant-time 仍是 UNKNOWN。

| 端點 | 受眾 | 欄位 | 來源 | 首輪與第二輪的暴露 | 能否推出首輪結論 | 證據限制 |
|---|---|---|---|---|---|---|
| `GET /polls/:id/jury-assignment` | 已登入的本人 | `assigned`、`poll_id`、`reason_code` | `src/polls/service.ts` 573–576。SQL 仍讀 `case_id` 與 `round`：`src/polls/repository.ts` 815–818，但沒有放進 JSON | 兩輪同一組鍵。`reason_code` 沿用同一檢舉理由 | 不能。沒有輪次或前輪判定 | 靜態。沒有本輪抓包 |
| `GET /jury-assignments` | 已登入的本人 | `poll_id`、`title`、`reason_code` | 最終 SELECT：`src/polls/repository.ts` 791–793。`opened_at`、`case_id` 只用於 774–778 與 796 的排序 | 回應沒有這兩個內部欄位 | 排序不是輪次標籤。同一人不會同時坐同一題的兩輪 | 靜態 |
| `GET /polls/:id` | 審理頁也會呼叫 | `poll_id`、生命週期、標題、說明、分類、`status`、`closes_at`、`created_at`、`published_at`、選項文字、`user_participation_state: null`、品質徽章 | `src/polls/service.ts` 727–742 | 這是同一份問卷列，不是案件列 | 不能。時間是問卷的，不是某輪開案或結案時間 | 靜態。`public/frontend/jury-page.js` 的 `fetchPollContext` 打這一支 |
| `GET /polls/:id/governance-events` | 公開 | `event_id`、`poll_id`、`rule_code`、`action_code`、`is_emergency`、`occurred_at` | `src/governance/service.ts` 29–36；查詢 `src/governance/repository.ts` 8–14、61–68 | 這次第一輪 `upheld` 不新增中繼事件：`src/polls/jury.ts` 122–131。它不保證該題清單永遠是空的 | 不能靠單純空清單推知輪次。其他理由或歷史上的合法終局仍會出現，而且不可隱藏 | 審理頁程式沒有呼叫這支。陪審員仍可自己請求 |
| `POST /polls/:id/jury-judgments` 與上述錯誤 | 已登入的本人 | 成功 `{ recorded: true }`。錯誤只有 `error` 與 `message` | `src/http/poll-jury-routes.ts` 84、119–122；`src/polls/errors.ts` 沒有 round 字樣 | 兩輪相同的錯誤碼與訊息 | 不能 | 診斷日誌不在 HTTP 本文。`src/logging/safe-diagnostic.ts` 158–172 |
| 回應標頭 | 任何呼叫者 | `Content-Type`、`Content-Length` 由 `sendJson` 設定：`src/http/json.ts` 19–23。指派與清單另設 `Cache-Control: no-store`：`src/http/poll-jury-routes.ts` 54 | 沒有自訂 `ETag` 或 `Last-Modified`。Node 預設 `Date` 是這次回應的時間 | `Date` 不是 `opened_at`。同一題、同一理由的指派 JSON 沒有輪次欄位，長度不是獨立的輪次欄位 | 不能由這些標頭重建首輪判定 | 本輪沒有抓真實封包。若要補這一項，對同一題的第一輪席與第二輪席各抓一次 raw response，只比標頭名稱與 JSON 鍵。不做計時 |

正式 PG 與先前 fixture 的事件 id：

- PG 插入不帶 id：`src/polls/repository.ts` 880–891。資料表預設 `gen_random_uuid()`：`migrations/016_g5_public_governance_events.sql` 6。這只說明 id 不是由輪次欄位填入。本輪不把隨機 UUID 寫成「因此絕無旁路」。第二輪未結案時根本沒有這筆 id。
- 先前瀏覽器 fixture 在記憶體列沒有 id 時，用 `11111111-1111-4111-8111-` 加序號補上：`I:\WinTemp\www-f06-browser-20261102\harness.mjs` 23。那是 fixture，不是 PG adapter，不能拿來判斷正式事件 id。

沒有要先修的具體洩漏，所以沒有待放行的產品檔名。D1–D4 未核准，本輪不問、不實作。G7 與 F07 不重開。

### AGENTS.md §20

1. 修改檔案：本節與 `docs/launch-grok-handoff.md`。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：追溯沒有新增儲存，也沒有把使用者連到選項。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：沒有。沒有啟服務，沒有跑套件。
7. 剩餘限制：沒有本輪動態封包。標頭 `Date` 與 `Content-Length` 的結論來自程式設定，不是抓包。
8. 沒有 commit，沒有 push，沒有 deploy。
