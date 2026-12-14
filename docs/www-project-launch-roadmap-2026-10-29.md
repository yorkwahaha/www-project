# WWW Project 安全上架與營運 Roadmap

日期：2026-10-29。版本：R2（三人已簽認方向與門檻；第四人待簽認）。

## 接手第十三批（2026-12-14）｜Playwright E2E 進 CI（production 模式瀏覽器流程）

新增 `@playwright/test` E2E 與 CI `e2e` job：註冊→登入→建問卷→停收→收集 shells→session 中心→abuse 佇列→登出，
另含 creator origin loopback 例外與 `/health/live` metrics pattern 修正。明細見 [第十三批紀錄](./batch-13-playwright-e2e-v1.md)。
整體仍為 **LOCAL_ONLY / RELEASE_NO_GO**，`submissionsPaused: true` 不變。

## 接手第十二批（2026-12-14）｜營運小件：CIDR 信任代理、health/live、Prometheus metrics、purge 排程、CI 硬化

已完成：`TRUSTED_PROXY_IPS` CIDR 支援＋staging subnet 釘選、`GET /health/live`、`/metrics` Prometheus 格式、
compose `purge` 每日排程（預設 dry-run）、CI 最小權限＋`npm audit`＋compose config 驗證。
明細見 [第十二批紀錄](./batch-12-ops-hardening-v1.md)。未做：Playwright E2E、demo/live 收斂、push、真 staging。
整體仍為 **LOCAL_ONLY / RELEASE_NO_GO**，`submissionsPaused: true` 不變。

## 接手第十一批（2026-12-14）｜A2–A5：Abuse Review 佇列、Server 瘦身、還原演練、API 參考

已完成：013 abuse review 四表接線（新權限 `abuse:read/write`，處置僅記錄）、server 靜態路由表化＋安全 headers＋metrics token、
`ops:restore-drill` 自動演練（CI 以 built image 實跑）、`docs/api-reference-v1.md`＋守門測試，
以及 A6 live 路徑 mock 退場（品質 preview/假 follow/資格 placeholder；ui_state demo 預覽保留）。
明細見 [第十一批紀錄](./abuse-review-and-server-hardening-batch-11-v1.md)，驗證見 [takeover handoff](./takeover-handoff-v1.md)。
未做：push、真 staging。整體仍為 **LOCAL_ONLY / RELEASE_NO_GO**，`submissionsPaused: true` 不變。

## 接手第十批（2026-12-14）｜盤點第 2–4 刀：session 中心、營運硬化、staging 骨架

使用者選定先做盤點五刀中的 2–4（第 1 刀正式票儲存與 D-vote-1～5 維持停收待裁定）。
已完成：session 中心/匯出/匿名化刪除/管理員動態撤銷（migration 020）、request log 與 metrics、
scheduler `--watch` 常駐、備份 checksum/offsite/verify、CI docker build、staging overlay 與 runbook 骨架。
未完成且不得宣稱完成：OIDC/passkey/Email 選型、真 staging 主機與 TLS、push 遠端 CI、offsite 同步目標。
明細見 [硬化紀錄](./auth-session-center-and-ops-hardening-v1.md)、[staging runbook](./staging-deployment-runbook-v1.md)，
驗證數字（645 檔/3,248 測試、PG 119）見 [takeover handoff](./takeover-handoff-v1.md) 第十批。
整體仍為 **LOCAL_ONLY / RELEASE_NO_GO**，`submissionsPaused: true` 不變。

## 接手批四（2026-12-14）｜正式票決策包已備，待裁定 D-vote-1～5

[正式票決策包 v1](./vote-storage-decision-packet-v1.md)：證據、讀者清單、候選比較、接受門檻與編號決策。未獲裁定前維持 R5 停收。接手進度總表見 [takeover-handoff-v1](./takeover-handoff-v1.md)。

## 目前交接（2026-12-02）｜R5 無票候選已驗收

| 工作 | 本次結果 | 尚缺條件 |
|---|---|---|
| 正式票設計及獨立審查 | 完成資料流與獨立 AI 審查。具名交易／歷史解密及全體同向顯示各有具體反例，兩個候選均退回。 | 新協定與公開輸出設計須同時通過隱私審查，才能進入新計票、含票切換與回退。[審查決議](./official-vote-storage-design.md) |
| 無票驗收與 staging 準備 | R5 固定拒絕投票與參考回答；兩次建置雜湊相同，隔離 HTTPS、實體備份還原、一般登入與治理測試通過。 | 實際 staging 的主機、DB、可信代理、備份位置與操作人員。回退只能切到已驗證同樣停收的服務，否則維持入口停寫。[封裝與演練收據](./launch-local-candidate.md#r5-no-vote) |
| 邀請及全面開放 | 備妥 HTTPS 唯讀驗證、使用者資料說明草稿及公開註冊／復原的決策條件。 | 真實治理及值班人員、客服窗口、公開身分驗證和保存政策、目標流量及發布決策。真機驗收依使用者指示另行安排。[公開營運準備](./public-launch-readiness.md) |

整體仍為 **LOCAL_ONLY / RELEASE_NO_GO**。歷史 scoped 10/12 衡量原清單，無法換算成發布百分比。

## 發布阻塞（2026-12-02）｜正式票可從 PostgreSQL 資料列版本重新關聯

1. **停止收真實票與含票的切換演練。** R4 每筆正式票會在同一交易新增具名防重 token，並更新一個指向選項的分片計數。PostgreSQL 在兩個資料列版本保留建立它們的交易識別。當該計數版本仍可見時，即使應用日誌完全關閉，也可能辨認該使用者的選項。此情形觸及 AGENTS.md §3 的 Raw Option Linkage Ban。既有 10/12 是舊清單的驗收數；發布維持 **LOCAL_ONLY／RELEASE_NO_GO**。見[正式票交易](../src/polls/repository.ts)與 [PostgreSQL 系統欄位規格](https://www.postgresql.org/docs/17/ddl-system-columns.html)。
2. **證據界線。** 在全新 PostgreSQL 17.10 以只含整數的資料表驗證同一交易的新增、更新與不同交易的對照。獨立啟動的實體備份副本保留相同行為。產品正式票兩表皆空，全程未查詢個人的選擇。實際 staging、歷史票與生產環境均未檢查。[驗證收據](./launch-local-candidate.md)
3. **解除條件。** 排定正式票儲存設計審查，同時保住同帳號防重、token 與計數的原子性，以及禁止重建選擇。候選方案須涵蓋線上資料列版本、實體備份、WAL／CDC 與低流量時的可推斷性，通過獨立隱私審查後再恢復含票排空與回退驗收。維持原有 TTL、分片數與門檻。收窄讀取權限或關閉 SQL 日誌不足以解除此門檻。
4. **可獨立完成的工作。** 已測無票實體備份還原、同一 HTTPS 連線上的維護模式，以及 Windows WebKit 的登出返回。工作樹已修復登出返回時表單仍保留出生年月／地區的問題。凍結的 R4 封裝仍是原版。實體 Safari、實際 TLS／代理、排程、備份目標、操作人員與切換授權仍待到位。見[本機實測與限制](./launch-local-candidate.md)。

本日另已完成[正式票儲存可行性初審](./launch-policy-decisions.md#official-vote-storage-review)與[無票排程暫停、補跑與失敗恢復演練](./launch-local-candidate.md#scheduler-timer-rehearsal)。設計初審確認 G4、D3 和 G7 均須保留「已成功投票」的語義。

## 本機續接（2026-12-02）｜R4 Linux 容器排空與斷線恢復

1. **已測試**。在隔離 PostgreSQL 確認合成註冊寫入正在等鎖後，由 Docker 向 R4 的 Node 主程序送出 `SIGTERM`。兩案均拒絕新連線。期限內解除鎖定時，原請求收到 201。超過 HTTP 排空期限時，客戶端斷線，資料庫隨後仍完成寫入。重啟後兩案都只有一筆帳號，原憑證可登入。見 [R4 本機收據](./launch-local-candidate.md) 與[受邀註冊的斷線處置](./operator-invitation-runbook.md#registration-after-disconnect)。
2. **下一個門檻**。scoped 維持 **10/12**，**LOCAL_ONLY／RELEASE_NO_GO**。M4 仍需操作方提供 staging 目標、隔離 DB、TLS／代理、備份目標、程序管理方式與切換授權，屆時在實際入口驗證停止寫入、排空與還原。手機 Safari 的 BFCache 仍待真機。見 [Phase 316-B §5](./www-project-phase-316b-node-staging-cutover-planning-checkpoint-v1.md#5-phase-315-operator-input-blockers-still-open)。

## 前次提交（2026-11-26）｜固定 R4 已驗收的上架前基準

1. **已提交／已封裝**。本提交固定 R4 對應的上架前修補、測試與驗收文件，包含洛杉磯時區的受邀註冊修復。R4 於提交前由工作樹快照建置，封裝 SHA-256 為 `791002bdb9cb185e24b0b32117b3b8b20b151441dfcaa1c5242c3829589362d9`。438 個檔案逐一對上 manifest，17 個遷移與 R3 完全相同。一般測試 3,168 項通過、14 項跳過，PostgreSQL 整合測試 117 項通過。見 [R4 候選套件收據](./launch-local-candidate.md)。
2. **已測試**。本機 HTTPS 與 Chrome 驗證註冊、登入 Cookie、Origin 拒絕、登出、正式票防重、停權錯字校正雙盲審及 F11 五步人工撤銷。兩個本機實例重啟後皆拒絕作廢的兩組 Bearer 與兩個 Session。Chrome 真實 BFCache 還原未保留選擇。排程驗證含限額、重跑、並行及異常資料拒絕。同一隔離 DB 的 R3 → R4 → R3 保留切版前後票數與防重 token，並可讀取 R4 建立的 Session。
3. **剩餘門禁**。scoped 維持 **10/12**，**LOCAL_ONLY／RELEASE_NO_GO**。F05 舊列沿批准政策延期。F11 有合成演練證據，正式操作待人員與環境。真機 BFCache、正式 TLS／代理、實際備份目標、正式切換與排空仍待驗。M4 依 [Phase 316-B 的操作方清單](./www-project-phase-316b-node-staging-cutover-planning-checkpoint-v1.md) 等待 staging 輸入和授權。未 push 或部署。

## 前次續接（2026-11-26）｜R3 本地候選包及隔離還原通過

1. **已封裝／已測試**。R3 從含 F07／D3 與個人資料修正的工作樹快照建置。438 檔在安全解壓與實跑後逐檔對上 manifest，生產依賴還原及 17 個遷移通過。解壓目錄的正式模式 Node 入口通過 13 項 HTTP 驗證，含停權陪審拒絕、正式票防重與個人資料讀寫。一般測試 3,168 項通過、14 項跳過，隔離 PostgreSQL 整合測試 116 項通過。見 [R3 候選套件收據](./launch-local-candidate.md#r32026-11-26解壓啟動與隔離還原通過)。
2. **隔離備份還原**。合成資料以 PostgreSQL 17 備份至新庫，遷移版本、正式票 token 與彙總票數、陪審席次與判定一致。還原後 DB readiness 及個人資料 API 通過。原庫、歷史庫和資料卷保留。沒有新增資料表、遷移或 API。
3. **剩餘門禁**。scoped 維持 **10/12**，**LOCAL_ONLY／RELEASE_NO_GO**。新版候選封裝與單機合成資料還原已取得證據。真機 BFCache、正式 HTTPS／代理、實際備份目標與相容回退演練仍待驗。Staging 依 Phase 316-B 等待 operator 輸入與執行授權。F05／D2 和 F11／D4 仍依批准政策處理。未 commit、push 或部署。

## 前次續接（2026-11-26）｜F07／D3 通過本地驗證，scoped 10/12

1. **已修改**。陪審判定寫入時檢查帳號為 `active`。PostgreSQL 在既有治理交易中用同一個 `INSERT ... SELECT ... FOR SHARE` 鎖住帳號列並寫入。停權先取得鎖時，判定等待後回傳 `403 POLL_FORBIDDEN`。判定先取得鎖時，停權等待交易完成，既有判定和席次保留。少於七張判定時維持開案，沒有第二輪或公開終局。正式投票、席次分配和 `personal_data` 緊急路徑沿用既有流程。
2. **修復整合回歸**。全套 PostgreSQL 測試發現 `PUT /users/me/profile` 原有 SQL 的 `$2` 型別無法推斷（`42P08`），合法更新回傳 500。參數以 `DATE`／`TEXT` 判定，出生月份使用純日期傳入。原有欄位、信任層級規則與 HTTP 契約仍適用。
3. **資料表與 API**。無新資料表、欄位、遷移或路由。既有陪審 API `POST /polls/:id/jury-judgments` 對停權帳號回覆 403。判定寫入只讀帳號狀態，不讀投票選項、正式票或結果。
4. **已靜態檢查／已測試**。`npm run typecheck`、`npm run build`、`npm run migrate:check`、`git diff --check` 均通過。`npm test` 630 檔、3,168 項通過、14 跳過。PostgreSQL 17.10 全套 27 檔、116 項通過，含兩種鎖先後、在任陪審員同時投票與判定、六張判定維持開案。亦在 `America/Los_Angeles` 驗證個人資料更新及清除。HTTP 測試用合成有效 Bearer 驗證 403，確認診斷不含憑證、判定或投票選項。正式模式 build 在 loopback 驗證存活與 DB readiness（均 200），僅帶 `X-User-Id` 的陪審 POST 回 401，測後關閉 HTTP listener。
5. **測試環境**。隔離 PostgreSQL `www-f07-d3-20261126-pg` 使用 `127.0.0.1:55437/www_test` 與專用卷 `www-f07-d3-20261126-pgdata`，完成 001–017 首次套用及重跑。新容器與卷保留供複驗，歷史庫未操作。
6. **剩餘門禁**。F05／D2 舊分裂列依批准政策延期，F11／D4 仍依賴五點人工撤銷。新版候選包、真機 BFCache、HTTPS／代理、備份還原與 staging 驗收待辦。維持 **LOCAL_ONLY／RELEASE_NO_GO**。未 commit、push 或部署。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 歷史總審（2026-11-06）：F04／D1 本地有界接受，scoped 9/12

**`WWW-F04-IMPL-R2-20261106`：PASS_SCOPED／PASS_VERIFIED（本地指定範圍）。** AGY 主作程式與測試，Cursor 獨立複查及唯一 PG 執行，Codex 核對指紋、程式、收據及工作樹邊界後接受。整體維持 **LOCAL_ONLY／RELEASE_NO_GO**。本輪依使用者指示未開 F07，未 commit／push／deploy。

1. **已修改**：19 檔白名單實改 18 個產品／測試檔，`suspended-correction-service.ts` 未變；另有作者交接、獨立複查與本 Roadmap。新分數只取題目層官方 counter 合計，`score=min(N,100)`；持久分數 100 表示內部 `high_spread`，沒有另存字串／布林欄位。提交算分與建單同交易，超過 24h 的套用重算與副作用同交易，缺值／NULL／查詢失敗回滾；雙人獨立審及 option-text 禁令保留，高分不阻擋合法停權校正。
2. **時鐘與退修已閉環**：取得 request 與 poll 鎖後才取一次有效時刻；7 日過期提交先於問卷資格，option-text shape 守門仍先於 expired COMMIT。四個跨窗 PG 案例先觀察 request `RowShareLock` 與確切 blocker，再推進時鐘；counter 在父列鎖前寫入，失敗時收束背景 apply。R1 REVIEW_RED 與原 hash 保留，不計為當時通過。
3. **已靜態檢查／已測試**：Cursor 獨立 typecheck／build exit0；針對性 unit／HTTP **11 檔 112 項通過**；F04 三個 PG 套件加 admin HTTP **4 檔 22 項通過**。NULL 探針 3 條、受控 PostgreSQL statement_timeout 探針 3 條均通過，回滾無文字／分數／狀態／log／notice／governance 副作用，逾時後同 pool `SELECT 1` 成功。TEMP payload 測試 exit0，內部 score=100，列出的管理員提交／審查／稽核及公開 governance／feed／result 回應均無分數或標記。未跑全庫；沒有瀏覽器、真機、正式環境或部署接受。
4. **獨立總審證據**：作者與 Cursor 的 19 份 R2 hash 均一致，Codex 最終親核 **19/19、0 mismatch**；變更範圍檢查及 `git diff --check` exit0。作者自測 admin 116 等結果另記，不與 Cursor 112 混加。作者交接見 `docs/launch-agy-implementation-20261106.md`；獨立收據及各命令見 `docs/launch-cursor-review-20261106.md`；TEMP 根目錄 `I:\WinTemp\www-f04-r1-20261106`。首次 timeout harness callback 缺陷 exit1 已保留，修正後負控制／三探針才計入逾時證據。
5. **資料表／API／隱私**：無新表、欄位或 migration，既有 17 遷移在新隔離庫套用。既有校正提交／套用行為更新，無新路由或對外分數欄位；安全錯誤碼為 `CORRECTION_SCORE_UNAVAILABLE`。不讀投票選項、使用者或 token 來計分，不進公開結果或投票前排名，無新增敏感日誌、metrics、APM 或 analytics。
6. **環境保留**：新容器 `www-f04-r1-20261106-pg`，ID `9245f445e062ab2aae6873118f891e06a0db468eb85b4b730831e55dd15f0735`，`127.0.0.1:55436`，卷 `www-f04-r1-20261106-pgdata` 保留。最終 `vote_count` 為 `bigint NOT NULL`、NULL 列 0、本票其他 session 0；庫內保留 1 列已知 PG HTTP 測試問卷 `PG HTTP Original Title`／active，不能再稱業務表全空。原 5432／5433／55432 容器與卷未操作；dirty tree、R1／R2 收據與既有封裝均保留。
7. **剩餘門禁／下一次續接**：scoped 由 8/12 增為 **9/12**，僅新增 F04。F05／D2 舊分裂列按批准政策延期，不能算完整完成；F07／D3 active 守門未開工，下次須另派精確白名單及同交易／並行驗收，不動正式投票熱路徑、不撤舊判定或補席；F11／D4 仍是既有五點人工撤銷，未執行正式操作。正式 HTTPS、代理、備份恢復、真機及發布門禁仍待驗，舊候選封裝未為本票重建。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

下方復工、R1 退修及 11/02 停工內容均為歷史，以本節最終總審狀態及最新使用者分工為準。

## 歷史：本輪復工（2026-11-06）：AGY 主作／Cursor 複查

使用者要求先讀 Roadmap，再由 Codex 任專案總監，負責決策、派工及最後總審；**AGY 主作程式，Cursor 獨立複查**。本指示解除 11/02 的 `PAUSED_BY_USER`，並取代舊角色配置；D1–D4 的 `USER_APPROVED` 保留。

1. 已查 live Herdr：AGY `wA:p2`（Gemini 3.8 Flash High）、Cursor `wA:p3`（Grok 4.7 Extra High）、Codex `wA:p1`。已向兩位實際派發 F04 計畫／獨立驗收準備，兩位均觀察到 `working`。
2. 首票 `WWW-F04-IMPL/REVIEW-R1-20261106`：Codex 已審閱 `producer/plan.md` 並放行其中 14 檔，加三個既有 PG 測試檔（correction-request／correction-apply／suspended-correction）。總審早檢發現入 repository 前固定時間可能因鎖等待跨過 24h／7d，已再精確放行 `correction-apply-service.ts`／`suspended-correction-apply-service.ts` 傳遞 clock，**共 19 檔白名單**；須以取得必要鎖後的有效時刻及確定性並行案例驗證，不改門檻。AGY 唯一寫入產品／測試，Cursor 待作者凍結後獨立驗收。`high_spread` 採既有持久分數 `100` 承載等價狀態及具名內部判定，不另存獨立字串／布林欄位，不借用管理員決定紀錄；無新 schema／公開 API。F04 已開始實作，尚未驗收。
3. 修改前 Git porcelain 為 126 筆，基線／相關程式指紋保存在 `I:\WinTemp\www-f04-r1-20261106\director`；不覆蓋既有 dirty tree。作者／驗收者收據分別獨占同票 `producer`／`reviewer` 目錄。
4. Cursor 為唯一 PG 執行者，已啟動既有 Docker Desktop 並用本機既有 `postgres:17-alpine` 建立新容器 `www-f04-r1-20261106-pg`（ID `9245f445e062ab2aae6873118f891e06a0db468eb85b4b730831e55dd15f0735`）、新卷 `www-f04-r1-20261106-pgdata`、`127.0.0.1:55436/www_test`。Codex 獨立 inspect 確認身分／卷／loopback。`pg_isready`、既有 001–017 遷移 exit0，業務表零列；連線只進子程序。真 PG 功能尚未驗收。保存的 `www-m3-live-r1-20261102-postgres-1` 本次 inspect 為 `exited 255`／restart=no；Cursor 未對它 stop／start／rm，舊卷未寫入。不得沿用本段環境就緒宣稱產品 PASS。
5. F04 有界接受後才派 F07 新判定 active 守門。D2／D4 按已批政策維持限制；不重做已綠 F06、封裝或全套。Scoped 暫維持 **8/12**，**LOCAL_ONLY／RELEASE_NO_GO**；未 commit／push／deploy。

### 歷史：F04 R1 退修（2026-11-06）：當時 REVIEW_RED

AGY R1 已凍結並交付作者 typecheck／build、admin 113 項等自測；Codex 核對 19 份 hash 全部一致，與復工前基線相比實際 18 個產品／測試檔改變（`suspended-correction-service.ts` 未變）。作者自測不構成獨立接受。

Cursor 已交 `reviewer/review-red-pg-tests.md`，Codex 接受 **REVIEW_RED**：鎖後由另一連線 INSERT counter 會卡外鍵父列鎖；四個跨 24h／7d 案例未先觀察真正 blocking；名為 NULL／例外的案例只測不存在題目；移動 poll 鎖後，資格檢查先於 7 日過期提交亦需修正。四個跨窗案例尚未執行，不宣稱動態通過。

已派 AGY 在原 19 檔內修 R2，保留 R1 收據並另存 R2 hash；Cursor 凍結後獨立重驗。若 NULL 故障注入暫改約束，只允許本票 55436 隔離庫測試的 try/finally，測後須獨立核對 `vote_count NOT NULL` 已恢復；不改 repository migrations、不碰歷史庫。`assertApplyTargetShape`／option-text 禁令仍須先於 expired COMMIT。**F04 未完成、F07 未開工；scoped 8/12 不變。**

下方 11/02 停工狀態與舊作者／驗收角色均為歷史交接，以本節的復工授權及分工為準。

## 最新交接（2026-11-02）：D1–D4 已批准，PAUSED_BY_USER

使用者明確指示：**「整套採用，不過我們今天先做到這裡。Agent 們的額度已經差不多見底了。做個總結、更新 Roadmap，等下次額度恢復再繼續。」**

因此 `WWW-MVP-SIMPLE-POLICY-R1-20261102` 的 D1–D4 整套規則已獲明確批准；今天停止新實作、測試、服務／PG操作、封裝與背景輪詢。Codex已通知Grok／AGY，兩者通知前即為idle，不要求再消耗額度回覆或寫交接。**額度恢復不構成自動開工指示；下次使用者明確恢復後才續派。** 下方歷史「D1–D4未核准／PROPOSED」以本節與政策索引最新批准記錄為準；其餘保護門禁保留。

### 本輪成果與證據界線

1. F06：瀏覽器7項核心案例及R1補證、metadata靜態票有界接受。統計timing未知，不宣稱全面無側通道。
2. G7：既有取消路徑補齊發布10分鐘內／零正式票，同交易守門與vote-first／cancel-first、鎖等待超窗PG證據已接受。
3. 基礎驗證：G3三處測試日期修復；最新普通npm test為 **630 files passed、3142 tests passed、14 skipped（3156總數）**，排除integration。typecheck／build與17遷移的隔離套用已有各票證據，不需要復工即重跑。
4. 真入口：選填WWW_BIND_HOST，明確127綁定；死DB與活DB的健康／認證負控制已接受，RA404與未認證vote兩入口401已驗。不等於正式登入、正向選票或真機通過。
5. R2候選：438檔，本地安全解壓／依賴還原／解壓後真入口9項HTTP通過。archive SHA256 `3579b46d342b09df5c58d981252c8da393b026a1e9f0cdbe740fee8675de43c9`，manifest SHA256 `8b73aff618f77d6b8c2b99d7f351eb0be0524d71ee521bd0624a6a6636b91fc0`；HEAD+dirty，非乾淨commit。原R1仍保留，不將其算動態通過。

### 已批准但尚未實作的政策

1. **D1／F04**：`score=min(N,100)`，N僅題目層官方票總和；100標記high_spread。有效零與缺值分開，缺值／例外／逾時整筆回滾。恆雙人獨立審；提交鎖定24h、逾24h套用前重算、7日拒絕；舊未結案24h內沿用舊分數。高分不阻擋已合法雙審停權校正，分數不公開／不入排名，option_text仍禁止。**已解除規格未批准阻塞，產品仍是stub，不能說F04已實作。**
2. **D2／F05**：不背景掃描／自動修復潛在舊分裂列；具體遇到再另案隔離修復。不丟棄／清空真資料，不因接受延期就宣稱F05完整完成。
3. **D3／F07**：已投票者不入席，入席後仍可投正式票；新判定須active。舊判定／席次保留、不替補；未滿7不產生新終局、不自動解除隱藏或停權，可無限期停滯；既定personal_data緊急路徑保留。**active新守門尚未實作；其餘已有F07工作不重做。**
4. **D4／F11**：不補發、不換user_id、不自助復原／新增在線撤銷。沿五點完整人工核對：核對帳號、同DB交易停權及全session撤銷、全Bearer撤銷、重啟全實例、驗證後續受保護請求拒絕。沒有一鍵／in-flight取消保證，也未授權真憑證發放或正式DB操作。

### 下次最小續接順序

1. 先讀本節、`AGENTS.md`、`docs/launch-policy-decisions.md`，查工作樹及live Herdr狀態／模型；不沿用pane可用性假設。總監僅派工／總結，Cursor Grok4.7主製作、AGY Gemini3.8Flash獨立驗收，一檔一writer，直接閉環後一次回報。
2. **下一票尚未派發：先做F04最小分數實作**。依已批准D1局部讀service／交易repository／in-memory對應，給精確白名單；先RED後最小GREEN，驗0／99／100／超100、提交鎖定、24h重算／7日拒絕、缺值回滾、獨立雙審不可關閉及合法停權校正。只讀題目層合計，禁止raw option linkage、公開分數或改排名。若實作需新表／欄位／API，先交具體必要性，不能擅擴。
3. F04接受後再派F07新判定active守門與同交易／並行保護驗收；不改正式投票熱路徑、不撤舊判定、不補席／加超時終局。D2／D4按批准政策記錄與最小手冊同步，不另造自動化。不重做已綠封裝／全套，只在新改動需要時驗證。

### 必須保留的環境與禁止動作

- 保留全部dirty tree，不reset／clean／checkout覆蓋；不commit／push／deploy。整體scoped仍 **8/12**，LOCAL_ONLY／RELEASE_NO_GO；政策批准不等於功能、營運或發布完成。
- 專用活庫容器 `www-m3-live-r1-20261102-postgres-1`，ID `6ad374f70e21b976c312bf8ef925c2203bda39049d2669e6c126b8405094de11`，127.0.0.1:55432，卷 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata`。最近本輪inspect確認運行；**下次必須重驗，不能視為即時狀態**。業務表零資料、rate-limit有測試資料；本交接不停止／重置／刪除。先前5432／5433與全部歷史容器／卷也保留。
- PG helper會TRUNCATE，不能指向保存的歷史卷／正式DB；必要PG測試須先明確識別隔離環境與唯一執行者，DATABASE_URL只置子程序。不以5432／5433沿用舊連線，不按process名稱kill。
- R1／R2及所有TEMP raw／clean收據保留。R2路徑：`I:\WinTemp\www-m3-local-candidate-r2-20261102\producer`；活庫及普通測試收據：`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer`；其他交付見各票handoff。
- Cursor本輪新會話 `8df61cec-ad11-427b-a125-762d8d6a252c`；舊79.7%會話 `c760ff91-1d39-460a-ab88-48fdf5c1669b`保留。最近pane為Cursor w8:p4、AGY w8:p3、Codex w8:p1，復工先查實體狀態。

本收尾僅文件批准記錄／roadmap，無產品／資料表／API變更、未重跑測試，未commit／push／deploy。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 復工派工（2026-11-02，使用者明確恢復）

### 最新審查：最小政策方案確認可審，一次提請使用者批准

**WWW-MVP-SIMPLE-POLICY-R1-20261102：VERIFIED_REVIEWABLE**。Codex已讀完整主表／短註與雙方交接，接受這是一套具體可裁定的單一MVP方案，不是產品或政策已批准。D1明確min(N,100)／100高傳播標記，單一題目層合計自動計算、fail-closed、24h／7日與獨立雙審保留；舊未結案24h內保留舊分數的代價須連同提請。D2潛在舊分裂列延後另案，不因此聲稱F05完整。D3維持已投票者不入席、入席後可投票，active才可新判定；舊席／判定保留，未滿7可無限期停滯。D4不補發／不換身份／不新增自助或在線撤銷，沿既有五點完整人工處置。

D4「驗證新舊請求401」以**撤銷完成後，持原有Bearer／Cookie所發出的後續受保護請求均被拒絕**為準；不包含已在執行中的請求、不承諾公開端點401。這是澄清既有無in-flight取消保證，不增新功能。

下一步一次向使用者提請整套批准；未收到明確回答前，不派F04／F07產品實作、不改數字門檻／停權判定規則，也不部署。批准後先派F04最小實作，再派F07 active守門；F05延後與F11營運限制按批准結果記錄，仍不假稱上架門禁全綠。Scoped維持8/12，LOCAL_ONLY／RELEASE_NO_GO，本票零產品／DB／API修改，零測試，未 commit／push／deploy。

### 最新方向與派工：規則、操作從簡，四項政策一次完整裁定

使用者明確要求規則與操作越簡單越好。採「單一預設、既有路徑、系統自動處理、不增加人工算分／補件／覆核層級」方向；不把這次方向指示當成具體新門檻或D1–D4已批准。總監調整先前偏多的封裝／重驗調度，停止增加同類票，優先解除真正政策門禁。

已派 **WWW-MVP-SIMPLE-POLICY-R1-20261102**：Grok `w8:p4` 唯一writer於原 `launch-policy-decisions.md` 頂部整理最多一頁的完整單一建議與作者handoff；AGY `w8:p3` 依AGENTS／agent-spec§16／治理§6–9唯讀獨立核對並只寫其handoff。不是再盤點或列多套套餐：每項須有一句規則、實際操作步數、接受的代價、批准後第一張最小實作／驗收，雙方一致後一次回報Codex，再向使用者一次提請完整裁定。

F04必須補齊最簡單且有意義的自動公式與全部數字／值域／失敗策略／24h重算等，不再把數字留到另議；新數字仍標PROPOSED。所有校正維持獨立雙審，高分不阻擋合法停權校正，分數不入排名／公開。F05不自動修潛在分裂列、遇到另案，不假稱無歷史資料或已完成。F07評估投票不另加互斥、active才新判定、舊判定與席次保留、不遞補、未滿7無新終局且不自動解除既有隱藏／停權，個資緊急路徑保留；停滯代價須清楚，新政策仍待批。F11沿用受控人工撤銷並濃縮核對表，全部Bearer／session／實例不可少，不新造補發身份、自助復原或在線撤銷流程。

本票只文件，產品／測試／配置／DB／API凍結，不服務／測試／build／封裝／憑證／正式操作，不新增phase文件。Scoped仍8/12，LOCAL_ONLY／RELEASE_NO_GO，未 commit／push／deploy。

### 最新裁示：R2 封裝還原與解壓真入口本地動態接受，候選子階段收尾

**WWW-M3-LOCAL-CANDIDATE-R2-20261102：有界 PASS_VERIFIED，票閉合**。Codex 親算 archive SHA256 `3579b46d342b09df5c58d981252c8da393b026a1e9f0cdbe740fee8675de43c9`（313165 bytes）及 manifest SHA256 `8b73aff618f77d6b8c2b99d7f351eb0be0524d71ee521bd0624a6a6636b91fc0`，均與作者／獨立收據一致；核對 reviewer receipt 的438檔比對／安全排除／依賴還原與R1-R2三檔差異。舊R1完整保留，R2身份為HEAD+dirty（porcelain126），不是乾淨提交或release。

原始 `r2-runtime-receipt.json` 可解析，`archiveDynamicallyPassed=true`、`httpPass=true`、`sideEffectsPass=true`：AGY確從R2解壓目錄真入口驗9項HTTP，PID69168僅127.0.0.1:38765、業務表零列；rate-limit是視窗重設後stored count5，不誤稱必然在前值上加5。收尾PID／port消失，gracefulDrainClaimed=false。可明確區分R2具本地動態通過事實，R1仍未動態驗收；不擴張為正式登入／正向投票／HTTPS／代理／備份恢復／真機或發布通過。

`npm-test-summary.clean.json`已獨立解析，exit0／630 files passed／3142 passed／14 skipped／3156總數，引用原raw SHA256 `73ef0e71d5b5b0e7b5cbf9b92187beec15ec29a4976409619541acff2506219c`，原始混合紀錄保留。本輪沒有為收據補正重跑測試；Codex僅核對證據，未自行重驗runtime。

**本輪本地候選封裝／還原與負向HTTP驗證子階段收尾，不代表整個M3完成。Scoped仍8/12，LOCAL_ONLY／RELEASE_NO_GO，D1–D4維持PROPOSED未核准。** 不再自動重跑／重建封裝或推進正式staging，後續政策／營運門禁仍待裁定與明確派票。已通知兩位本票接受並停止本輪背景輪詢，保留dirty tree、R1／R2、專用DB容器卷與所有歷史環境，不清理／停止共用程序。這不是PAUSED_BY_USER，也不是專案全部完成。

本票無產品／測試／schema／API變更，未 commit／push／deploy。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

### 最新裁示：活庫真入口與普通基線接受；封裝 R2 對齊新 build

**WWW-M3-LIVE-DB-RUNTIME-R1-20261102 有界 PASS_VERIFIED，票閉合**。Codex 核對原始 live-runtime 收據／遷移清單／作者交接，並唯讀 inspect 確認容器 `www-m3-live-r1-20261102-postgres-1`（6ad374f70e21…）運行、127.0.0.1:55432、卷 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata`。17 遷移套用 exit0 且 schema清單一致；新build真入口PID25200只聽127.0.0.1:38765，9項HTTP（含ready200、RA404、未認證vote兩入口401）通過，業務表零列／counter總數零，只有rate-limit5次寫入；PID／port退出，graceful未驗。未將舊R1 archive稱動態通過。

普通npm test原始紀錄為 exit0，**630 files passed、3142 passed／14 skipped，共3156**，新增bind-host8案。Codex發現 `npm-test-receipt.json` 為混有ANSI／vitest輸出的文字加尾段JSON，不能當可解析JSON（尾段summary亦空）；不否定原始綠燈。已要求AGY原檔保留，另添plain合法JSON摘要與raw SHA256／精確數量，不重跑測試。

已派 **WWW-M3-LOCAL-CANDIDATE-R2-20261102**：Grok `w8:p4` 將已驗新build製成獨立R2 archive／manifest與來源指紋，保留原R1（5bfe28bb…／256c92fc…）；來源／產品／測試／配置／依賴凍結，不重build／全套。作者獨占R2 producer、原候選收據R2段與handoff；AGY獨占R2 reviewer／其handoff及舊測試合法摘要。獨立核hash／安全解壓／精確R1-R2差異／依賴還原後，從**R2解壓目錄**真入口執行同9項HTTP，對齊封裝bytes與runtime證據。

本票明確允許AGY沿用其剛建立的上述專用測試DB（先核container／卷／17schema／業務零資料），不是歷史卷測試重置；不建立新庫、不重跑migration、不TRUNCATE／清理／重建。只允許預期rate-limit增量，業務表仍零，不送option／帳號／憑證。自有PID與loopback仍須實證，原有所有容器卷保留。兩位直接閉環後一次通知Codex。Scoped **8/12**、D1–D4未核准、LOCAL_ONLY／RELEASE_NO_GO不變；未 commit／push／deploy。

### 最新裁示：bind host 與死庫真入口票接受；隔離活庫驗證開工

**WWW-M3-BIND-HOST-R1-20261102 有界 PASS_VERIFIED，票閉合**。Codex 核對本票 helper／測試／原始 runtime-receipt，親算 src/app.ts、dist/app.js、dist/index.js 三個 SHA256 均與交付一致；整體 app diff 中 readiness 接線屬先前變更，未當本票新增。新 helper 保留未設／空白時原 listen(port)，僅指定 WWW_BIND_HOST 才傳 host；無 schema／API／auth／投票熱路徑變更。

作者 RED 後 GREEN，局部 3 files／15 tests、typecheck、build 報 exit0。AGY 真入口 PID 49332 只聽127.0.0.1:38765，health200／ready503／users-me兩種401／creator401／admin-invalid401共六項通過，收尾 pidGone／portGone為true，gracefulDrainClaimed為false。這只證明本票工作樹新build與死DB負控制；舊archive／manifest保持凍結，未動態驗收。Scoped **8/12**、LOCAL_ONLY／RELEASE_NO_GO、D1–D4未批准不變。

已派 **WWW-M3-LIVE-DB-RUNTIME-R1-20261102**：Grok `w8:p4` 唯一writer專屬TEMP harness／compose方案、原候選收據本票段及作者handoff；AGY `w8:p3` 唯一Docker／PG／服務／完整普通測試執行者並寫其handoff／TEMP收據。只在55432空閒且既有本地PG17 image存在時，建立全新 `www-m3-live-r1-20261102` project／容器／新卷與127.0.0.1:55432/www_test，inspect確認不同歷史卷後才套既有001–017。不得使用5432／5433或停止／刪除／重建既有環境。

以同一新build真入口、production、明確loopback及clean env驗health200／ready200、偽header不回退、RA空JSON404、未認證vote／vote-by-index空JSON401；不送option／index、不建立帳號／登入／有效憑證／選票，確認相關token／counter零副作用。rate-limit預期測試庫寫入另列。只停止自有服務PID，保留新容器卷；不虛報Windows優雅排空。因bind-host改動在上次全套之後，AGY另以不帶DATABASE_URL／憑證的子程序跑一次普通npm test，記實際新增測試數與skip，不改斷言。typecheck／build沿前票，不重跑其他integration／smoke。

本票產品／測試／配置／依賴／migration凍結，具體失敗先報白名單，不自行修碼。兩位直接閉環後AGY一次通知Codex。未 commit／push／deploy，不解除正式環境／政策門禁。

### 最新裁示：啟動前置票接受；選填 bind host 與 dead-DB 真入口驗證

**WWW-M3-RUNTIME-PREFLIGHT-R1-20261102 有界接受**，只屬靜態／plan-only／阻擋門檻收據，不是 dead-DB HTTP 表已動態通過。Codex 核對 producer patch／plan 與 reviewer 原始收據，採作者相容方案：僅 `src/app.ts` 新增選填 `WWW_BIND_HOST`，trim 後空或未設維持單參數 listen(port)，非空才 listen(port, host)。不採 reviewer TEMP 舊段落的 HOST／強制改預設／index 白名單／5433 示範；已通知其依最終方案補正，不另開退修票。

已派 **WWW-M3-BIND-HOST-R1-20261102**：Grok `w8:p4` 唯一 writer `src/app.ts`、新增 `tests/http/app-bind-host.test.ts`、候選收據本票段及作者 handoff／TEMP。先 RED 後最小 GREEN，局部驗證兩種 app factory、空白／未設相容分支與指定127實際地址；跑必要 health／shutdown 局部回歸及 typecheck／build／diff，不跑普通全套或 PG。其他產品／測試／index／auth／SQL／ready／配置／依賴不在白名單。

AGY `w8:p3` 唯讀獨立驗收、唯一 runtime 執行者，以 clean child env 從本票 fresh build 的真正 `node dist/index.js` 啟動，production、明確127綁定、空閒HTTP埠與已確認無監聽的127.0.0.1:55432死DB。先查自有 PID 的監聽地址，再驗 health200／ready503、偽 X-User-Id 不回退、creator／admin拒絕。只用無權限假測試設定，不生成真憑證／登入／投票，不建立DB或容器、不碰現有PG。RA與vote需正常隔離庫，此票不以死庫500當業務拒絕。

原 archive／manifest 凍結不覆寫；本票若通過也只證明新build，不等於原封裝已動態驗收。Windows 自有PID收尾須核對退出與port消失，未有正面hook證據不宣稱graceful排空。兩位直接閉環後AGY一次通知Codex。Scoped **8/12**，D1–D4未核准，LOCAL_ONLY／RELEASE_NO_GO不變，未 commit／push／deploy。

### 最新裁示：本地候選包有界接受；真入口啟動前置核對

**WWW-M3-LOCAL-CANDIDATE-R1-20261102：有界 PASS_VERIFIED / LOCAL_ONLY / RELEASE_NO_GO，封裝票閉合**。Codex 已讀原始 reviewer-report、作者收據與 handoff，親算 archive SHA256 `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` 及 manifest SHA256 `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421`，均與交付一致。archive 為 312970 bytes／438 files，原產物與 manifest 維持凍結。身份仍為 HEAD c08b80b 加 dirty 來源指紋，非固定提交或 release。

AGY 已獨立核對 archive 路徑／allowlist／438 檔 hash、來源不漂移、隔離 npm ci omit-dev ignore-scripts exit 0 與靜態入口解析；這不是服務啟動、正式認證、PG runtime 或遠端部署驗收。來源與依賴未在 repo 修改，無資料表／API 變更。Scoped **8/12**；D1–D4、HTTPS／代理／備份恢復／真機等門禁保留。

啟動前發現具體限制：現有真入口的 app.startHttpServer 使用 `server.listen(port)`，未指定 host，不能直接把啟動稱為 loopback-only。已派 **WWW-M3-RUNTIME-PREFLIGHT-R1-20261102**：Grok `w8:p4` 追查既有配置可否安全限制127.0.0.1；若無，提出精確最小白名單／相容預設／驗收與 TEMP patch 提案，不 apply repo 或修改候選。同步交付具體 runtime 入口、cwd、必要 env 鍵（不讀真秘密）、安全負控制、健康檢查與自有 PID／隔離資料方案。作者只寫原候選收據 preflight 段、handoff 及專屬 TEMP；AGY `w8:p3` 唯讀獨立核對並只寫其 handoff／TEMP 收據。

本票不啟服務、不連 PG、不建立容器或憑證、不安裝或跑套件／build，不以 mock／攔截生產檢查冒充真入口可用。兩位直接閉環後一次通知 Codex，再決定動態票白名單。未 commit／push／deploy，不動歷史程序／容器／卷。

### 最新調度：Cursor 換新會話，M3 本地候選包準備

使用者明確要求檢查待機並續派下一階段。Herdr 即時確認 Grok `w8:p4`、AGY `w8:p3` 均 idle；Cursor 畫面為 Grok 4.7 Extra High／MAX、上下文 **79.7%**。既有作者／驗收 handoff 與本 roadmap 已完整記錄前票結果，決定保留舊會話 `c760ff91-1d39-460a-ab88-48fdf5c1669b`，切換新空白會話 `8df61cec-ad11-427b-a125-762d8d6a252c`；以 CLI 可用模型 `grok-4.7-xhigh` 延續指定模型，不刪歷史。

下一票 **WWW-M3-LOCAL-CANDIDATE-R1-20261102**：本機建立可稽核候選套件與 manifest／SHA256，獨立檢查封裝完整性及秘密排除，不連部署平台、不操作正式環境、不發放憑證。Grok 唯一 writer 候選 TEMP 產物、`docs/launch-local-candidate.md` 與作者 handoff；AGY 唯讀獨立驗收，僅寫其 handoff／獨立 TEMP 驗收收據。產品、測試、依賴鎖檔及配置保持凍結；候選標識須包含 HEAD 與 dirty 來源指紋，不把未提交工作樹稱為固定提交或 release。D1–D4 仍未核准，候選維持發布 NO-GO。下方歷史「停止新增工作」由本次明確續派取代，資料保護界線不變。

切換結果已確認：舊 Cursor 正常退出、保留 resume ID，新會話透過 Herdr start 進入同 pane／cwd，畫面為 Grok 4.7 Extra High／MAX、空白新對話（目前顯示 256K）。正式派票後兩位均已由 Herdr 確認 working。Grok 可為候選產物 fresh build 一次；AGY 可在其獨立解壓 TEMP 目錄沿原 lock 執行一次 omit-dev／ignore-scripts 依賴還原檢查，不改 repo、不啟服務／碰 PG。這僅為本地封裝驗收，不是發布授權，未 commit／push／deploy。

### 最新裁示：G3 測試時鐘票閉合，普通本地基線轉綠；政策仍待裁定

**WWW-G3-TEST-CLOCK-R1-20261102：有界 PASS_VERIFIED，票閉合**。Codex 核對兩支測試完整 diff，僅三行 closesAt 改為 Date.now 加原本一天間距；固定業務 now、24h／每日額度與全部斷言保留，產品未改。核對原始 target-tests 與 npm-test log：AGY 獨立目標 2 files／6 tests 通過；普通 `npm test` exit 0，**629 files passed、3134 tests passed、14 skipped（共 3148）**，沒有新增 skip。這不是所有 3148 案都已執行，也不是 integration／smoke／真機／部署全綠。

原 RED log 仍保留於 `I:\WinTemp\www-m3-local-baseline-20261102\npm-test.log`；作者及驗收 GREEN log 位於 `I:\WinTemp\www-g3-test-clock-r1-20261102`。diff check exit 0；typecheck／build 引用產品未變的 G7 結果，migrate:check 引用 migration 未變的 M3 結果。Codex 僅審查未重跑。

本票修改僅兩支 G3 測試與相關交接／基線收據；無產品、資料表或 API 變更。整體工作樹仍有先前既有 dirty 變更，不能把「本票產品零修改／兩檔三行」誤讀為整個工作樹乾淨或只含本票差異。未新增日誌／資料流／選項聯結，未 commit／push／deploy。

**Scoped 仍 8/12**。本輪標準本地基線已完成，不再重複套件或另開未授權政策實作。D1–D4 尚無使用者批准；維持 PROPOSED，等待既有提問的回答，不把等待視為默認同意。已通知 Grok／AGY 本輪票閉合，停止新增工作與背景輪詢；保留所有既有程序、容器、卷及未提交變更，不自行清理。本節是已授權檢查收尾與政策依賴等待，不是 PAUSED_BY_USER，也不是發布完成。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

### 最新裁示：本地基線收據接受，兩支 G3 測試時鐘最小修復

**WWW-M3-LOCAL-BASELINE-20261102：RECEIPT_VERIFIED，原測試紅保持紅**。Codex 核對原始 log、兩支測試與發布 validation：`npm test` exit 1，629 files 中 627 passed／2 failed；3148 tests 中 3129 passed／5 failed／14 skipped。五項皆因 fixture 的 2026-08-24 截止時間已過期，在建立問卷時被 `Date.now()` 發布驗證拒絕，尚未執行檢舉斷言。這不是已確認產品回歸。`migrate:check` exit 0、17 檔只檢查未套 SQL；`git diff --check` exit 0。typecheck／build 引用 G7，不重跑；原 log 保留於 `I:\WinTemp\www-m3-local-baseline-20261102`。

已派 **WWW-G3-TEST-CLOCK-R1-20261102**。Grok `w8:p4` 唯一 writer 僅 `tests/http/g3-poll-report-routes.test.ts`、`tests/polls/g3-poll-report.test.ts` 三處 seed 的 closesAt，改用實際 Date.now 加既有一天間距；保留固定業務時鐘、24h／每日額度與全部斷言，不改產品驗證、案例、skip 或配置。作者只跑目標兩檔及變更 diff 檢查，更新 baseline 附錄／作者 handoff。

AGY `w8:p3` 唯讀獨立審查，只寫其 handoff；交付後重跑目標兩檔與完整 `npm test` 一次、diff 檢查，記錄全套數量與 skip 是否變動，新 log 放 `I:\WinTemp\www-g3-test-clock-r1-20261102`。產品未變則沿用 G7 typecheck／build；migration 未變沿用前票。無 PG／服務／integration／smoke／Docker 操作，測試子程序不帶 DATABASE_URL／真憑證。失敗先保留分類，不改 skip／斷言湊綠。兩位直接閉環後一次通知 Codex。

Scoped **8/12**；D1–D4 仍未核准。本輪 Codex 僅核對證據與更新 roadmap，未修改產品／資料表／API，未自行測試，未 commit／push／deploy。

### 最新裁示：F06 metadata 靜態票閉合；標準本地基線檢查開工

**WWW-F06-METADATA-AUDIT-20261102 有界接受、本票閉合**：Codex 已核對作者／驗收交接、欄位矩陣與首輪 upheld 不寫公開事件的實作。證據等級為「已靜態檢查、未發現具體元資料洩漏」，不是本輪動態抓包或全面無側通道保證，統計計時維持 UNKNOWN。公開治理事件可能含同題其他理由／歷史合法終局，不保證清單永遠空；本結論限當前首輪 upheld 不新增中繼事件。已通知雙方補明文字界限，無需重做測試或隱藏合法終局。無產品／資料表／API 變更，scoped **8/12**，D1–D4 仍未核准。

已派 **WWW-M3-LOCAL-BASELINE-20261102**：AGY `w8:p3` 唯一檢查執行者，核對設定後執行普通 `npm test` 一次、`npm run migrate:check` 一次及 `git diff --check`；測試子程序不帶 DATABASE_URL／真憑證，不碰 PG／Docker／服務／integration／smoke。G7 剛通過且產品未變的 typecheck／build 沿用前票，不重跑；無 lint script 不虛報。

Grok `w8:p4` 為主製作及唯一 writer：`docs/launch-local-baseline.md` 單一檢查收據與作者 handoff，依 AGY 原始 log／exit 核對分類；AGY 獨占其 handoff。全員產品／測試凍結，本票不改碼。失敗須區分實際回歸、歷史文件斷言、未核准政策探索及環境，保留原始全套紅綠狀態，不 skip／排除／放寬斷言。需要修復先交具體白名單，由 Codex 下票裁定。兩位直接閉環後由 AGY 一次合併通知 Codex。本票不是發布驗收，未 commit／push／deploy。

### 最新裁示：G7 最小修復有界接受；F06 剩餘 metadata 唯讀盤點

**WWW-G7-WITHDRAWAL-R1 有界 PASS_VERIFIED，票閉合**。Codex 已核對兩個 cancelPoll、PG vote-first／cancel-first 案例程式、作者及獨立驗收交接；額外唯讀 inspect 確認 `www-g7-r1-20261102-postgres-1` 正運行、loopback `127.0.0.1:5433`、專屬卷 `cfe3ab0306b079d83dd57276c2a78453a13958456df8d271ef7b4dc1f70f05fe`，本輪未自行重跑套件。目標測試檔 diff whitespace 檢查無錯，僅有 LF／CRLF 提示。

產品修改僅兩個既有 cancelPoll：鎖後取 clock_timestamp，檢查發布時間（含 10 分鐘邊界、拒絕缺失／未來時間）及是否存在正式票 token，再寫取消；保留非本人／重複取消語義，不讀 counters／option／使用者名單，不修改內容。無資料表／API 變更。AGY 獨立執行 official-vote PG 9/9（含超窗鎖等待）、public-lifecycle PG 6/6、reference-answer PG 8/8、unit/source-guard 13/13、typecheck/build，皆報 exit 0；作者已確認接受，作者未執行 PG。這不是正式認證、真機或部署驗收。

**Scoped 維持 8/12**，G7 不增加 F01–F12 分母內的已結案數。D1–D4 仍未核准；歷史容器卷保留，不進行清理／正式資料操作。未 commit／push／deploy。

下一票 **WWW-F06-METADATA-AUDIT-20261102** 已派 Grok `w8:p4`（唯一 writer：m2e-implementation 本票段及作者 handoff）與 AGY `w8:p3`（獨立驗收：m2e-validation 本票段及其 handoff）。只對先前明列未驗的 ID／時間／錯誤／header 欄位做聚焦靜態 trace，核對實際端點序列化與 PG／fixture adapter 差異，判斷是否讓第二輪未提交者推知首輪結論。不重做已閉合瀏覽器案例、不承諾統計 timing／constant-time 安全；未知列 UNKNOWN。發現具體缺陷先報最小重現與白名單，不自行修復。本票不寫產品／測試、不啟服務、不跑套件、不操作 PG／fixture；兩位直接閉環後一次通知 Codex。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

### 最新裁示：修正版決策包／G7 審計接受；G7 最小修復開工

接受修正版 `launch-policy-decisions.md` 與 G7 既有路徑審計的文件／靜態成果，不視為 D1–D4 政策核准。使用者尚未回答既有問題，所有 PROPOSED 維持未核准；不重複提問、不實作未決政策。Scoped 仍 **8/12**。

已派 **WWW-G7-WITHDRAWAL-R1**。既有規格已確認發布後 10 分鐘內且零正式票才能取消，因此不依賴 D1–D4。沿現有取消 API 與 `polls FOR UPDATE`，在同交易取得鎖後檢查發布時間及正式票 token 是否存在，再寫取消狀態；不讀選項或 counters、不改內容、不新增 API／schema、不改正式投票熱路徑／鎖／TTL／shards。取得鎖後的時鐘必須避免交易起始 NOW 造成過期漏放，精確時間邊界須有測試。

Grok `w8:p4` 唯一 writer：`src/polls/repository.ts` 與 `src/polls/in-memory-repository.ts` 的 cancelPoll、`tests/polls/lifecycle-transition.test.ts`、`tests/polls/lifecycle-transition-source-guard.test.ts`、`tests/integration/official-vote.pg.test.ts` 的 G7 範圍，以及作者 handoff／決策索引 G7 交付段。先 RED 再最小 GREEN，僅跑必要局部測試及 typecheck／build。其他共享函式／路由／errors 如需變更先回報，不自行擴白名單。

AGY `w8:p3` 唯讀獨立審查，獨占其 handoff，且為唯一 PG 測試執行者；作者不並行操作 PG。只允許既有工具／本地 image 建立全新一次性隔離 project、卷與空閒 loopback port，inspect 核對後在測試 DB 套既有 migration 與跑目標案例。保留歷史卷容器及其他服務，禁止指向歷史卷或正式 DB 執行會 TRUNCATE 的 helper。DATABASE_URL 僅置於測試子程序。若環境阻塞即如實回報。

驗收包括窗內零票／精確時間邊界／窗外與缺時間拒絕、已有正式票拒絕、Reference Answer 不計入、非本人／重複取消、內容不變，以及真 service 的 vote-first／cancel-first 兩種鎖順序與 token／counter 完整性。不得改 SQL／鎖或靠固定 sleep 假定順序。兩位直接閉環後由 AGY 一次通知 Codex。本輪 Codex 僅審查及更新 roadmap，未跑測試或修改產品，未 commit／push／deploy。

### 最新審查：決策包局部退修；D1／D2／D4 待使用者回答，G7 先查既有路徑

Codex 已讀決策索引及雙方交接，暫不接受整包文件 PASS：G7 已有 `cancelPoll`（PG repository:1418、in-memory:434、service:373、HTTP route:60）與 lifecycle-transition 測試，不能依短窗關鍵字未命中推論功能不存在。D4 僅撤 Bearer 並重啟不會作廢既有 Cookie，完整人工撤銷須遵守 runbook §5–6 的全部憑證、全部 session、全部實例要求。D3 保留既有判定、不撤席與允許停權後未來提交是不同決策；認證／撤銷可能阻斷提交，入座快照不保證七張判定齊全，不可繞過停權。三類歷史孤兒僅為已知分裂情境，未經正式庫存盤點不能斷言確有其列。

已向使用者提請 D1 缺資料／查詢失敗整筆回滾（數字仍未批准）、D2 暫不修復潛在歷史分裂列或先準備唯讀盤點方案、D4 暫不換發／不新增在線 API 並保留完整人工撤銷要求。本節記錄提問，不構成回答或批准；D3 待修正後再提請決策。

已派 Grok `w8:p4` 局部修正 `launch-policy-decisions.md` 及作者 handoff；AGY `w8:p3` 唯讀獨立複核並更新其 handoff。同時派 **WWW-G7-EXISTING-PATH-AUDIT**：沿既有取消、共享 helpers、投票鎖序及既有測試核對短窗／零票守門，提出最小修復計畫與精確檔案範圍，不重做既有功能、不新增平行 API。本票不寫產品／測試、不測試、不啟服務、不碰 PG／fixture／正式環境；兩位直接閉環後一次通知 Codex。

Scoped 維持 **8/12**；Codex 僅更新本 roadmap，未修改產品、資料表或 API，未跑測試，未 commit／push／deploy。

### 最新裁示：F06 瀏覽器票連同 R1 有界閉合；下一票決策索引

Codex 核對 `r1-validation-report.json`、`governance-controls.json`、雙方交接與 AGY 原始 runner：兩輪必要 DOM 骨架各 20 節點且比較相等；合法終局 `community_report_jury/rejected` 正控制為 HTTP 200／1 事件，第二輪未終局為 HTTP 200／0 事件；判定函式嚴格要求 200 與 events 陣列，合成 500／404／null／中繼 upheld 均被拒絕。接受 **WWW-F06-BROWSER-20261102 + WWW-F06-BROWSER-R1-EVIDENCE 有界 PASS_VERIFIED，本瀏覽器驗收票閉合**。Codex 本輪只審查原始證據，未自行重跑。

證據保留於 `I:\WinTemp\www-f06-browser-20261102\evidence`（原 26 檔）及 `r1-evidence`（補 6 檔）。合成故障屬驗收函式檢查，非活伺服器故障注入；拒絕 upheld 僅適用第二輪尚未終局的中繼事件檢查，不禁止合法終局公開事件。固定測試身份、in-memory、Node fetch 與真瀏覽器證據維持分層；正式認證、PG、手機實機、生產及未測時間／ID 等側通道不在本票結論內。

**Scoped 仍 8/12**：F06 早已計入，不因補瀏覽器重複加分；F04、F05 歷史孤兒、F07 中途失格、F11 營運仍未閉合。本次僅更新 roadmap，無資料表／API／產品變更，未 commit／push／deploy。

已派 **WWW-POLICY-DECISION-PACKET-20261102**，Grok `w8:p4` 獨占 `docs/launch-policy-decisions.md`（單一決策索引）及作者 handoff，AGY `w8:p3` 唯讀獨立審查並獨占其 handoff。整理上述四類既有規則、真正待決點、建議選項／取捨及選定後最小實作驗收；嚴格區分已確認規格下的工程工作與需要使用者決策的政策，不重開已接受修復。另提出不依賴未定政策的最小下一票，供總監裁定而不自動執行。本票僅文件，不測試、不啟服務、不操作 fixture／PG／正式環境、不修改產品／測試／migration，不生成憑證。雙方直接閉環後一次通知 Codex。

### 最新裁示：F06 瀏覽器主要流程有界接受，T2 證據補強 R1

Codex 已核對雙方最新交接、26 檔證據清單、原始 validation-report.json、作者 harness 與 AGY brain 下的 runner，並直接檢視第二輪審理及送出成功 PNG。接受已呈現的本人入口、兩輪頁面、guest／outsider、投票頁解耦、失敗分流與送出／重訪等有界證據；本次未自行重跑瀏覽器或測試。

暫不採全票 PASS_VERIFIED：T2 的 `!govEventsJson || ...` 會把治理事件 API 非成功回應也當無洩漏，且 runner 沒有實際比較兩輪 DOM 結構，文件卻稱嚴格同構。這是驗收缺口，不是已確認產品缺陷。重複 POST 與治理事件屬 Node fetch 證據；身份為固定 resolver，403／404／500／斷線為 fixture 注入。未驗時間／ID 等側通道不推論為全部通過。Scoped 維持 **8/12**，F06 已在既有計數內，不因補瀏覽器重複加分。

已派 **WWW-F06-BROWSER-R1-EVIDENCE**：Grok `w8:p4` 獨占原 TEMP fixture/harness 與作者兩份文件；AGY `w8:p3` 獨占其 brain scratch runner 與驗收兩份文件。只補 T2 fail-closed、已知壞回應／中繼事件負控制、合法公開終局事件正控制及兩輪必要 DOM 結構比較，保留原證據。命令補絕對路徑／cwd；其他檢查如無原始輸出僅列執行者回報，不為補文件重跑。兩位直接閉環後一次通知 Codex。產品、專案測試、PG 與待決政策保持凍結，不重跑已綠全庫，未 commit／push／deploy。

使用者授權恢復後續工作，並重新指定 Cursor Grok 4.7 為主製作、AGY Gemini 3.8 Flash 為獨立驗收。以下歷史 PAUSED_BY_USER 已由本次恢復指示解除；保護與未決政策限制仍有效。

1. Codex `w8:p1` 僅派工、結果審查、總結及維護本 roadmap，不開額外 Codex 支線、不親寫產品或重跑既有綠燈套件。
2. 已實際派發 **WWW-F06-BROWSER-20261102**：Cursor `w8:p4` 與 AGY `w8:p3` 均經 Herdr 確認 working；這僅為開工證據，不是交付或驗收通過。
3. Grok 獨占本票 TEMP fixture/harness、`launch-grok-handoff.md` 與 `launch-m2e-implementation.md` 新增段落；AGY 獨占 `launch-m2e-validation.md` 與 `launch-agy-handoff.md`。兩位直接修復／驗收閉環，均確認後由 AGY 一次通知 Codex 審查。真正阻塞或超出白名單須提早回報。
4. 先補 F06 真瀏覽器驗收，不重做已接受的 F06 R1／F07。只允許隔離 in-memory 假身份 fixture，不碰 PG。產品／測試先凍結；若真瀏覽器重現 F06 缺陷，Grok 才可最小修改 `public/frontend/jury-page.js`、`public/frontend/poll-jury.js`、`public/jury.html` 及對應既有 F06 前端測試；其他檔需先報具體缺陷及範圍。
5. 必驗本人清單至審理入口、兩輪盲審與旁路、本人／guest 隔離、投票頁解耦、上下文失敗 fail-closed、錯誤分流及判定送出／重複處理。區分真瀏覽器、fixture、正式認證、PG 與手機實機證據，不以 HTTP 200／DOM mock 冒充瀏覽器驗收。
6. F04、F05 歷史孤兒、F07 中途失格與 F11 營運政策僅彙整待決點，不擅自實作。保留 dirty tree、歷史容器卷及共用程序；未授權 commit、push、deploy、正式資料操作或憑證發放。

目前仍 **8/12 scoped**，本票待交付。Codex 本次僅更新本 roadmap，無資料表／API／執行路徑變更，未跑產品測試，未 commit／push／deploy。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 下週續接交接（2026-10-31，PAUSED_BY_USER）

使用者明確要求本專案先告一段落、下週再繼續。**即刻停止新派工、修改、測試及背景複驗；以下復工歷史不構成繼續執行授權。** 待使用者明確恢復後，從本節續接，不自動定時啟動。

### 已完成及證據分級

1. 整體 scoped 仍 **8/12**，不是發布完成率；未 commit/push/deploy，保留所有既有未提交變更，不 reset/clean/覆蓋。
2. F06 R1：既有 scoped 接受；真瀏覽器驗收尚未閉合。
3. F05：短交易與 R1 scoped 接受；相對時鐘 fixture 修正後，三項真 PG 並行/衝突案例經 Codex 獨立實跑通過。三類歷史孤兒恢復仍未閉合，不擅加掃表/排程或恢復政策。
4. F07-A：三項真 PG 額度案例通過並已接受；不推論不同使用者永不互阻或生產無死鎖。
5. F07-B2：產品最小實作已完成，非等待重新開始。兩項受控 token 注入 PG 案例經 Codex 獨立實跑通過（排除/七席及最終 CTE 拒絕/治理 rollback）；自然鎖 R2 作者單項 1 passed/4 filtered、typecheck 通過，GLM 附檔唯讀複核 PASS，Codex 有界接受。最後一項沒有 Codex/GLM 獨立 PG 重跑。詳見 `launch-pg-resume-readiness.md`、`launch-f07-validation.md` 與本 roadmap 最新裁示。
6. F11-A/R1 與 F11-B1/R1：盤點及操作手冊文件交付接受；不是正式營運演練、憑證發放或帳號生命週期完成。參照 `launch-f11-assessment.md`、`operator-invitation-runbook.md`。

### 必須保留的限制與環境

- F04 Spread Score：SPEC_BLOCKED；F07 入座後投票/失格/判定/可能停滯等政策未決；不得由測試偷引入禁投、撤銷判定、遞補或超時。兩項 POLICY EXPLORATION 維持可執行 `it`，其未核准期待不列產品驗收，正式命令以 `-t` 分組。
- 舊「8/8 正式票全綠」曾改寫 FOR UPDATE→FOR SHARE，**不得當作原鎖序證據**；該 helper 已移除，由受控 fixture 與原鎖自然等待分層取代。更早外層 repo hook 未命中的 RED 亦不得當產品缺陷證據。
- 本輪專用容器：`www-f05f07-reverify-20261031-postgres-1`；最近確認 healthy、`127.0.0.1:5432`、DB `www_test`。新卷：`6953ec8a60d183521b297a60622b98caed3300216b2242dd0073cfb708aa0e75`。歷史卷 `ce841069…`、其他服務/卷保持不動。本次交接不停止 Docker、不刪容器/卷；下週使用前重新核對實體狀態，不能把本節當即時健康證據。
- PG helper 只驗 DB 名，不驗 host/port；beforeEach 會 TRUNCATE 測試業務/審計表。只允許明確識別的新隔離測試卷，單一測試執行者，不得指向歷史卷/正式資料庫。DATABASE_URL 只設測試子程序，不改全域環境。
- 真瀏覽器驗收仍待恢復。先前 F06 fixture 記錄 `I:\WinTemp\www-f06-browser-fixture.json`；程序存活及瀏覽器可用性未在交接時重驗，不直接依舊 port 宣稱可用，不廣泛終止 node。
- 預配憑證/全 session 撤銷/復原/試營運政策仍有門禁。未授權生成或發放真憑證、正式 DB 操作、重啟正式服務、TRUNCATE 正式資料或部署。

### 下週最小啟動順序與分工

1. 收到恢復指示後，先讀本節、AGENTS.md 及上述最新報告；查工作樹與 `herdr agent list`，保護未提交變更。不重跑已綠全套、不重新做 F07 已閉環修復。
2. Codex 保持總監、roadmap owner 與最終裁定；Writer 最近為 AGY `w6:p4`，唯一產品/測試/實作文件 writer。OpenCode `w6:p6` 最近已由使用者改為 Cloudflare GLM-4.7 Flash，僅唯讀複核，不交寫入工作。Argon `w6:p5`、Deepseek 曾耗盡額度；下週核對實際可用狀態，不沿用舊 pane/model 可用性假設。
3. 下一票尚未派發。先彙整 F04、F05 歷史孤兒、F07 中途失格、F11 營運政策的既有待決點，避免重開已定架構；能在現有規格下進行的下一項候選為 F06 真瀏覽器驗收。先確認瀏覽器與既有 fixture 可用，再限定派工，不能將文件 PASS 當實體驗收。
4. Writer 與唯讀 reviewer 直接閉環後合併回報；Codex 節省額度，只做必要核對/裁定。需要測試時明訂唯一執行者與範圍，避免同庫 TRUNCATE 互相干擾。任何真實阻塞保留具體證據，不改鎖或斷言湊綠。

本交接僅更新 roadmap 與停止通知；無產品、資料表或 API 變更，未重跑測試，未 commit/push/deploy。

## 復工調度（2026-10-31）

### 最新裁示：F07-PG-FINAL R2 有界接受

作者交付自然鎖單項 **1 passed / 4 filtered，exit 0** 及 typecheck exit 0。GLM 原會話壓縮舊 F11 上下文，Codex 中止該次等待，改以 Cloudflare GLM-4.7-Flash 短上下文附上完整測試檔作唯讀審查；CLI exit 0，Reviewer PASS，確認專用 gov/vote/observer pool 標籤、pg_blocking_pids 關聯、hook 不等待被阻塞投票、finally 收尾及未改鎖。Reviewer 回覆中的簡化 SQL 僅為概述，非可執行查詢引用。

接受 **R2 自然鎖因果案例的有界交付**：作者 PG 實跑 + GLM 附檔靜態複核，Codex 本輪未重跑，不稱 GLM 獨立 PG 實跑。結合先前 Codex 已實跑的兩項受控 token/CTE 防禦證據，本票閉環；不將特定時序推廣為所有並行/生產無死鎖保證，也不新增陪審禁投政策。

F05 歷史孤兒、F04 規格、F07 中途失格政策、F11 營運/復原與瀏覽器等發布門禁仍未閉合，總計 **8/12**。本輪不擴大重跑或新增產品票，測試與產品回到凍結等待後續調度。未 commit/push/deploy。

### 最新調度：GLM 接手 R2 唯讀複核，Codex 節省額度

使用者已切換 OpenCode `w6:p6` 為 GLM-4.7-Flash Cloudflare Workers AI，Codex 已確認終端模型顯示並派交 F07-PG-FINAL R2 單項唯讀複核。Writer `w6:p4` 維持唯一檔案 writer 與隔離 PG 測試執行者；GLM 須以實際讀檔行號與短引用審核鎖歸屬及收尾，核對作者命令/exit/輸出，不宣稱自己獨立實跑。兩位直接閉環後合併回報。Codex 僅作必要派工/結果裁定，不重跑同一套驗證。其餘 scope/8/12/禁止 commit、push、deploy 不變。

### 最新裁示：F07-PG-FINAL R1 獨立通過，受控防禦接受；鎖歸屬補強 R2

Codex 確認新隔離卷及 loopback 連線後，獨立執行 eligibility PG 檔 `-t 'CONTROLLED TOKEN FIXTURE|NATURAL LOCK ORDER' --reporter=verbose`：**3 passed / 2 filtered，exit 0**。確認 SQL/鎖改寫 helper 已移除，兩項政策為可執行 it。接受兩項受控 token fixture 的 PG 資格排除/七席與最終 CTE 拒絕/治理 rollback 證據，不稱自然正式投票交錯。

自然鎖案例確實完成，但觀測查詢只找同 DB 任意未授予鎖，沒有綁定本次投票 waiter 與治理 blocker，因此鎖因果證據尚未接受。已派 R2 僅補指定 backend/tag 與 pg_blocking_pids 關聯、wait_event_type=Lock、失敗時 promise/pool 收尾；不改 SQL/鎖模式/隔離/超時，只跑自然鎖單項與 typecheck。其餘案例、產品、政策保持凍結。Scoped **8/12**；未 commit/push/deploy。

### 最新裁示：F07-PG-FINAL 退回 R1，撤回改鎖測試的端到端定性

作者回報 8 passed/2 skipped，但 Codex 查明測試 `enableVoteConcurrencyWithGovTx` 將投票 SQL `FOR UPDATE` 改為 `FOR SHARE`；restore 只恢復 pool.connect，未恢復池內 client.query，可能污染後續案例。兩項政策探索亦被擅改為 it.skip。本輪不接受為正式票原鎖序 PG 驗收；先前未改鎖的獨立 F05、quota 證據保留。

總監先前指定在治理 hook 內等待正式投票提交的時序，須依實際鎖行為校正，不要求硬造不可達交錯。已派 writer R1：移除所有 SQL/鎖改寫，以新測試程序跑；恢復政策案例可執行，以命令篩選隔離；兩個 token 注入案例明列受控 repository 防禦證據；另以未改 service/SQL 的有界 barrier 與 PG blocking 證據驗證自然鎖等待及治理釋放後投票完成，不在治理 hook 反向等待被其阻塞的投票。

僅可修改 eligibility PG 測試與 readiness 報告，限跑三個目標案例，不重跑 F05/quota/26/政策，不改產品。無法觀測即回報，不以改鎖/改斷言湊綠。Scoped **8/12**，未 commit/push/deploy。

### 最新裁示：PG-RESUME-C 獨立四項通過；補最終 CTE 窗口證據

Codex inspect 確認專用容器 healthy、127.0.0.1:5432、新卷 `6953ec8a60d183521b297a60622b98caed3300216b2242dd0073cfb708aa0e75` 後，獨立執行 F05/eligibility 兩檔，以 `-t 'CONCURRENCY 1|CONCURRENCY 2:|ISOLATION 3'` 篩選：**4 passed / 2 skipped，exit 0**。兩項 skipped 為政策探索，不計修復。接受 F05 三項 PG 行為與 F07 複核前可見 token 排除證據。

證據限制：目前 eligibility hook 直接 INSERT token，未走正式投票 service；且提交點在 verify 之前，尚未驗證 verify 後至最終 CTE 的保護窗口。這不是已確認產品缺陷，不能據此宣稱完整端到端覆蓋。

派 **WWW-F07-PG-FINAL**：writer `w6:p4` 僅改 eligibility PG 測試及 readiness 報告。現案例改用真正式投票 service 並斷言 hook 恰一次；新增 verify 後/create 前投票提交案例，驗證 JurySeatVerificationError、治理 rollback 保留四筆檢舉/零案件席次、獨立投票 token 保留。只跑兩項正式案例，產品/政策凍結，失敗交證據不改 src。F05 歷史孤兒、F07 政策與其他發布門禁未閉，scoped **8/12**；未 commit/push/deploy。

### 最新裁示：PG 恢復成功，F07-A PG 案例接受；F05/eligibility 測試修正

Writer 已交付新隔離容器與卷（6953ec8a…，不同於保留歷史 ce841069…）、loopback 5432、001–017 migration exit 0。F07-A quota **3/3 PG 通過**，接受本組真 PG 案例證據，不擴張為生產無死鎖/所有使用者永不互阻。另報 26/26 舊 PG 回歸通過，記錄但後續不擅自擴大回歸。F05 三項被過期時間 fixture 擋住，尚未驗證治理並行。

Codex 查明 eligibility CONFIRMED 測試注入覆寫外層 repo，但 `createPgGovernanceTxRepository` 重新綁定 `listJuryEligibleUserIds`，交易路徑不呼叫原 hook。故原 assignment 非空不能證明候選投票已提交，撤回「精準重現產品缺陷」定性，保留原始失敗。B2 已有產品實作與 scoped 驗收，不能當作尚待開始實作。

已派 **PG-RESUME-C**，writer 僅改 F05 時鐘 fixture、eligibility CONFIRMED 的交易內測試注入及 readiness 報告。須斷言 hook 命中、候選在名單、獨立投票提交可見、排除候選且七個不同席次，再串行重跑這四項；產品/政策斷言凍結。兩項 POLICY EXPLORATION 的失敗仍屬未核准期待，不直接派產品修復。完成後交 Codex 獨立複驗。Scoped **8/12**，未 commit/push/deploy。

### 最新裁示：PG-RESUME-B 隔離恢復與真 PG 驗證放行

PG-RESUME-A 證實 Docker daemon 未運行、5432 無監聽；歷史容器卷尚不可查，不能推定遺失。Codex 核對發現 integration helper **僅驗 DB 名稱，不驗 host/port**；測試前置會 TRUNCATE 業務與審計測試表。因此不允許把本輪測試指向保留的歷史驗收卷。

已派 writer `w6:p4` 啟動既有 Docker Desktop（必要服務，背景視窗隱藏；不安裝/改全域環境），先查容器卷與本地 image。僅在 5432 空閒、本地 PG17 image 存在且新 project 名未使用時，以 **www-f05f07-reverify-20261031** 及 base+loopback override 建立新隔離容器/卷。核對新卷與歷史卷不同、127.0.0.1:5432/www_test 後，才可在該新測試環境套用 migration 與執行測試。既有容器/卷、其他服務不得停止/重建/刪除；阻塞即回報。

驗收分組：F05 三支、F07 quota 三支、eligibility 一支 CONFIRMED，共七項正式案例；兩項 POLICY EXPLORATION 另跑另列，未核准互斥/中途失格期待不能作為修產品契約。失敗先交證據，不改產品或測試來湊綠。Writer 僅可更新 `launch-pg-resume-readiness.md`；scoped **8/12**，實際 PG 結果待交付。未 commit/push/deploy。

### 最新裁示：F11-B1 R1 文件接受；PG 環境恢復盤點

OpenCode Deepseek 完成五項主要複核後額度耗盡，最後多憑證 P2/P3 由 Codex 直接核對 runbook §1/§4/§5/§6，確認已列同 user 全部憑證、所有實例、重啟後檢查及秘密不得展開至 argv。**接受 F11-B1 R1 文件交付**，不等於操作演練或 F11 結案，仍 **8/12**。

依使用者授權，已以 `opencode run --model cloudflare-workers-ai/@cf/zai-org/glm-4.7-flash` 啟動有界備援複核（另建短上下文 session，非原 w6:p6 已切換）。CLI exit 0，但回覆沒有可追溯讀檔工具證據且含文件未見措辭；不採為獨立 PASS，以 Codex 本輪直接核對為最後驗收依據。原 Deepseek 不重試。

下一票 **WWW-PG-RESUME-A**：writer `w6:p4` 僅可寫 `docs/launch-pg-resume-readiness.md`，一次唯讀確認 Docker/既有隔離容器卷/連線設定是否存在及 F05/F07 PG 套件與最小命令。不輸出秘密，不啟動服務、不改環境、不執行 migration/DB 寫入、不刪卷；阻塞即回報，由 Codex 再裁定。產品與其餘文件凍結，不重跑已綠單元測試。未 commit/push/deploy。

### 最新裁示：F11-B1 主體複核完成，文件收尾 R1

Writer 與 OpenCode 已交付 assessment 收尾與操作手冊，Reviewer 源碼對照 PASS；作者 typecheck exit 0，無產品修改或運維執行。Codex 核對後保留主體成果，但手冊最終驗收待一次有界 R1：撤銷不保證取消 in-flight 請求；帳號級處置須涵蓋所有實例與有效憑證；revoked_at 需合法日期及重載啟動快照；防重約束僅同帳號/同題及 token 保留範圍，不等同自然人唯一；復原核實條件仍待政策批准；curl headers/命令列示例僅假資料，不可直接替入真秘密或記錄 session。

已派 `w6:p4` 限手冊及必要 assessment 同句修正，`w6:p6` 等交付後僅複核上述五項，直接閉環合併回報。暫不派停權產品修補，陪審中途失格仍須區分現況與未決政策。操作手冊不代表憑證發放、DB 更新、重啟或部署授權，真 PG/瀏覽器未驗。Scoped **8/12**；未 commit/push/deploy。

### 最新裁示：接受 F11-A R1 盤點；派發 F11-B1 操作手冊

Writer 報告五套件 35 passed（7/13/6/7/2），OpenCode 已唯讀複核主要修正與收尾；Codex 本輪核對文件與 verifier 啟動快照，未重跑測試。接受為**現況盤點文件**，不代表帳號生命週期可營運或 F11 結案，scoped 仍 **8/12**。

Writer `w6:p4` 僅可收尾 assessment 三項精確度：PG 門禁退出碼與測試本體未執行分列；verifier 每次讀啟動快照、不支援熱載入；Bearer 不查停權僅為 resolver 層結論，下游仍可能另查 active。另派 **F11-B1：`docs/operator-invitation-runbook.md` 文件草案**，沿用既有機制，列配置、秘密保管/交付、註冊登入登出驗收、三層撤銷、停止條件及待決操作。先引用適用既有文件，避免重複。

OpenCode `w6:p6` 等交付後一次唯讀複核，與 writer 直接完成文件修正再合併回報。產品/測試/scripts/migrations 凍結；**憑證生成工具、真憑證發放、DB 更新、重啟及部署均未放行**。不新增恢復/重置政策、不以換 user_id 迴避防重票。真 PG/瀏覽器與既有治理限制不變；未 commit/push/deploy。

### 最新裁示：B2 R2 PASS_SCOPED；F11-A 文件退回 R1

OpenCode `w6:p6` 完成唯讀源碼及 inline fake/In-Memory 探針複驗：同 client 綁定、distinct 七席及 21 人預算分流成立。結合 Codex 83/83 與 typecheck，接受 **F07-B2 R2 PASS_SCOPED**；不代表 F07 整體閉合。保留真 PG BLOCKED、未提交投票快照窗、跨批鎖定不保證全域排序，以及既有案重複輸入的 adapter 回傳差異（不會新增殘缺席次）。總數仍 **8/12**。

F11-A 已交付盤點，但結報測試數與文件不一致，前端無 trim 說法與原碼矛盾，撤銷層級與政策風險需補正。已派 writer `w6:p4` 僅修 `launch-f11-assessment.md`；OpenCode 唯讀複核 R1 後合併回報。須區分單 session／全部 session／Bearer 憑證撤銷，補上換 user_id 可繞過按帳號防重票的風險，移除零 PII 與重置政策的過度推薦。**F11-B 憑證生成工具未放行**，不生成或發放真憑證、不修改 auth，不把便利工具當作已核准發布門禁。未 commit/push/deploy。

### 最新調度：使用者恢復工作；B2 R2 複驗及 F11-A 盤點

使用者已撤回暫停安排，授權繼續。Codex 完成 B2 R2 獨立回歸 **15 files / 83 tests passed**、typecheck exit 0；PG gate 缺 DATABASE_URL，exit 1。修正三個舊單席測試 fixture 並新增兩項 R2 回歸，未改產品。詳見 `launch-f07-validation.md` 頂部。

新增 OpenCode `w6:p6`（Deepseek v4.1 flash）僅做唯讀複驗，禁止任何寫入；額度耗盡才切換使用者指定 Cloudflare GLM-4.7 flash。已派 B2 同 client 與 distinct 七席及有界重選複查，結果待回覆。Argon `w6:p5` 額度阻塞不重試。

Writer `w6:p4` 已派 **F11-A 帳號流程盤點**，唯一可寫 `docs/launch-f11-assessment.md`；產品、測試與其他文件凍結。不開放新註冊政策、不改 auth，只交現況證據、邀請試營運缺口與至多一張最小後續票建議，回報 Codex 才裁定。既有 B2 產品檔案凍結待複查。Scoped 仍 **8/12**；F04 規格、PG/瀏覽器、歷史孤兒與中途失格政策限制不變。未 commit/push/deploy。

### 最新裁示：B2 產品交付獨立審核退回 R2

作者交付 33／33 與 typecheck/build 自驗；驗證 AGY 仍額度耗盡，Codex 做有界源碼審核與兩個獨立 fake／In-Memory 探針後退件：transaction repository 漏綁 `verifyJuryCandidates`，實際 `poolQueries=1/clientQueries=0`；In-Memory 接受同一候選 ID 重複 7 次，產生 `cases=1/seats=1`。已派原 writer 修同 client 綁定與 distinct 席次檢查及對應回歸，不擴大產品範圍。詳見 `launch-f07-validation.md` 的 Codex 審核節。

尚未接受 B2，作者自驗不等於獨立驗收，維持 **8／12**；PG／政策／歷史孤兒界線不變。未 commit／push／deploy。

### 最新裁示：B2 設計 R1 通過，恢復最小實作

Codex 聚焦讀取 implementation §13～14 與 RED 後，接受預算耗盡回滾及最終單語句複核的修正方向，已向 writer `w6:p4` 放行原範圍最小實作，不再等待耗盡額度的 `w6:p5`。**此為方案放行，非修後驗收**。

交付條件：候選快照不足與技術上限耗盡分流；最終 snapshot 恰 7 個不同合格席次才原子寫 case/seats；零回傳需分辨既有案衝突與資格失敗；技術錯誤安全回滾；保留兩輪鎖序與既有 CSPRNG。額外僅放行 `src/polls/errors.ts` 的最小安全技術錯誤類型，不帶候選名單或 SQL／原始 PG 錯誤。

作者須補強合法 UUID／7 席的 adapter 成功、資格失敗、既有案及 DB 故障測試，不能以單一席次和 SQL 字串檢查代替行為證據。政策探索斷言與正式驗收分離，保留探索歷史，不改禁投／中途失格政策。作者自驗後直接交 Codex 安排獨立修後審核；PG 仍待實測，維持 **8／12**，未 commit／push／deploy。

### 最新調度：驗證者額度耗盡，B2 設計 R1 退回

`w6:p5` 回報 individual quota reached，Codex 不重試、不擅自換模型，接手本次有界方案審核。閱讀 implementation §12～13 後，**尚不放行產品修改**：

1. 最多檢查 21 人的預算耗盡被誤當實際候選不足，可能留下第 5 筆 report 卻不開案。未檢查候選仍存在時，須技術失敗回滾，不得靜默返回；批次切片不得超過上限。
2. `verifyJuryCandidates` 先查、`createJuryCase` 後寫仍有 TOCTOU；users FOR SHARE 不阻擋正式投票 token 插入。最終寫入語句須重新核對完整資格且恰 7 個不同席次，原子產生 case/seats，不可只信先前 verifiedIds。

已派唯一 writer `w6:p4` 修正方案與必要 RED，直接回報 Codex。產品保持凍結；獨立修後驗收仍待可用驗證者，不以作者自驗代替。PG／政策／歷史孤兒界線不變，維持 **8／12**，未 commit／push／deploy。

### 最新裁示：B1-R2 修訂接受，限定放行 F07-B2

1. 接受 B1-R2 的規格／政策分層與實際 case→candidate 鎖序修訂，放行 **F07-B2：治理限定的時序 A 部分風險修補**。不修改正式投票、auth/profile/status 或提交判定契約；入座後投票、失格處置與遞補等新政策仍 POLICY_PENDING，本票維持既有行為。
2. Writer `w6:p4` 與 validator `w6:p5` 先確認有界重選／交易方案，再實作與獨立驗收。產品範圍限 polls jury／repository／in-memory-repository 與必要介面型別，保留既有隨機抽樣。兩輪都須恰 7 個不同合格席次才提交案件；不足 7 不留殘缺 case/seats 且保留 report。不得無限重試或鎖全體 users；耗盡技術重試預算不等於已證明候選不足，須失敗回滾。DB 錯誤不得吞掉。
3. 保證限席次寫入語句快照可見的已提交 token 與鎖定 users 狀態，不宣稱關閉未協調的投票並行窗。結報中的 bigint[] 為誤植，現有 schema／文件為 UUID，不改 schema。政策探索斷言與正式規格驗收分開，保留探索證據，不假稱修復或跳過已確認缺陷。
4. 兩位完成後合併回報 Codex；真 PG 仍待驗，總數 **8／12**。不新增 commit／push／deploy 授權，Codex 本輪未重跑測試。

### 最新裁示：F07-B1 接受定位證據，方案退回 R2

B1 回報 6 個 RED、F07-A 8／8、typecheck/build 通過，PG 仍 BLOCKED；僅接受執行與問題定位證據，不將未核准的測試期待等同產品契約。Codex 核對 §7 與實際呼叫順序後，要求兩位 AGY 完成一次有界 B1-R2，產品維持凍結：

1. 拆分判定先提交／投票先提交的時序；§7 的抽樣排除規則不等於已批准「判定與投票永不可都成功」。中途失格與結案停滯應區分明文規則、現有實作及待決政策，不無條件宣稱永久卡死。
2. 現行判定先鎖 case，再於結案路徑嘗試第二輪候選；提案的 users→case 順序尚未涵蓋這條真實路徑。需先完成一致鎖序、快照／提交保證範圍與有限交易方案，不能僅憑 UUID 排序宣稱無死鎖。
3. 治理限定複核不會封閉未協調的正式投票並行窗；開案前重選與已成案遞補須分清。提出不留部分 case／seats、候選不足 7 人保留 report 且不吞 DB 錯誤的最小方案，另整理至多兩個真正需使用者裁定的政策選項。

Writer `w6:p4` 與 validator `w6:p5` 直接更新既有報告及必要 RED／時序對照，合併回報後再裁定 F07-B2。仍 **8／12**，不重跑已綠全套，不新增產品／commit／push／deploy 授權。

### 最新裁示：F07-A 有界接受、F07-B1 派發

1. Codex 核對 `launch-f07-validation.md` 與合併結報，接受 **F07-A PASS_SCOPED（In-Memory／Fake PG Adapter／本地探針）**：RED 3 failed／4 passed，修後相關 69／69、獨立探針與 typecheck/build 通過。Codex 本輪未重跑；真 PG 測試缺 DATABASE_URL，仍 BLOCKED。F07 整體未閉合，總數仍 **8／12**。按 hash key 協調不等於不同 actor 絕無碰撞或生產無死鎖證明。
2. 已派 **WWW-F07-B1：席次資格競態方案＋可執行 RED**，暫不改產品。Writer `w6:p4` 僅新增對應 eligibility RED／PG 測試與更新既有 F07 implementation 報告；validator `w6:p5` 獨立核對並更新 F07 validation 報告。需區分抽樣至席次、席次至判定，以及投票／資格變更交錯，列出全部寫入者的原子協調點與鎖序。
3. 若需修改正式投票、認證、個人資料或帳號狀態寫入路徑，只提交最小方案與影響，待 Codex 放行 F07-B2。不得擅加禁止陪審員投票、撤銷判定、遞補或超時規則。兩位直接閉環後合併回報，真 PG 阻塞如實保留。不新增 commit／push／deploy 授權。

### 最新裁示：F05-B R1 有界接受、F07-A 派發

1. Codex 核對獨立驗證報告與合併結報，接受 **F05-B R1 PASS_SCOPED（In-Memory／Fake PG Adapter）**：獨立 60／60、嚴格 adapter 三場景探針、typecheck/build 通過。Codex 本輪未重跑。真 PG 測試 exit 1（缺 DATABASE_URL），原子性／並行及三類歷史孤兒仍未閉合，**總數維持 8／12**。
2. 已派 **WWW-F07-A：每日檢舉額度競態最小修復**。Writer `w6:p4` 先交鎖／交易方案與 RED 給 validator `w6:p5`，其確認不越界後可在本票授權內修復，再獨立驗證。限定每人跨題上限 5 次、quota 與 report 同 client 同治理交易、一致鎖序與有界等待，保留既有 duplicate／UTC 日界及 F05 行為，不新增資料表、不改正式票交易或資格政策。
3. 新票報告僅 `launch-f07-implementation.md`（writer）與 `launch-f07-validation.md`（validator）。產品白名單為 polls service／repository／in-memory-repository 與必要 types，對應 quota 測試及必要 F05 adapter 測試；兩人直接閉環後合併回報 Codex。真 PG 缺環境仍記 BLOCKED，不以 fake 證據宣稱並行驗證通過。
4. F07 席次資格競態保留為 F07-B 待派，F07-A 不代表 F07 完整結案。F04 SPEC_BLOCKED、F11 未開工；歷史孤兒恢復、部署均未新增授權。未 commit／push／deploy。

### 最新授權：Codex 已接回總監

依使用者明確指示，Codex `w6:p2` 接回統籌、派工、最終驗收與本 roadmap ownership；AGY Gemini 4 Argon `w6:p5` 恢復獨立驗證者並獨占驗證報告，AGY `w6:p4` 維持唯一產品／測試 writer 與實作報告 owner。以下暫代授權與調度台帳保留作歷史，現行分工以本節為準。Codex 延續最低限度統合、不重複跑驗證的方式。

接回錨點：F05-A R1 已由暫代總監接受；F05-B 首輪產品已交付，獨立審查因 PoolClient／Pool 判別、PG 測試 fixture 與 adapter 交易驗證缺口退回 R1。已要求兩位 AGY 直接完成 R1 修正／複驗，合併回報後由 Codex 決定下一票，不自行開 F07。scoped 仍 **8／12**；F05-B 局部通過不自動代表 F05 整體完成，真 PG 原子性／並行及三類歷史孤兒未閉合界線仍保留。F04 SPEC_BLOCKED，瀏覽器／PG 環境未取得新解除證據，未 commit／push／deploy。

### 最新授權：AGY Gemini 4 Argon 暫代總監

依使用者最新指示，Codex 暫停工作至額度恢復後另行交接。`w6:p5`（AGY Gemini 4 Argon）接任總監，負責獨立驗證、驗收決策、後續派工，並接管本 roadmap 與驗證報告；`w6:p4` 繼續唯一產品／測試 writer。此安排取代「需通知 Codex 放行下一票」：暫代總監依既有規格與證據決定 F05-A 後續可放行工作，不需等待或喚醒 Codex。不得跨越規格阻塞、隱私原則、未授權部署或其他既有界線。

交接錨點：F06 R1 已接受 PASS_SCOPED，8／12；瀏覽器與真 PG 仍 BLOCKED。當前 F05-A 為方案閉合＋故障注入 RED，尚非產品修復。暫代總監維持唯一 writer／獨立 reviewer 分工，記錄 Done／Next／Blocked、驗收證據、檔案 ownership 與未決事項，供額度恢復後交還 Codex；不自動宣稱已交回。未 commit／push／deploy。

#### 暫代總監調度台帳（2026-10-31 持續更新）

- **Done**：
  - **WWW-M2E-A／F06 R1**：`PASS_SCOPED`（累計 scoped **8／12**，非發布完成率；Owner: `w6:p4`，Validator: `w6:p5`）。
  - **WWW-F05-A R1（治理短交易方案閉合＋故障注入 RED）**：`ACCEPTED`（初版經 `w6:p5` 退回 R1 後，已改用同題交易級諮詢鎖 `pg_advisory_xact_lock('www_poll_jury', pollId)` 消除 `polls FOR UPDATE` 爭用並覆蓋 §3.1/§3.2 抽樣互斥，鎖序固定為 `1. 諮詢鎖 -> 2. poll_jury_cases FOR UPDATE`；`tests/polls/g6-f05-fault-injection-red.test.ts` 實測 4 failed／2 passed exit 1；`tests/integration/g6-f05-pg-concurrency.pg.test.ts` 接入真 PG helper 實測 exit 1 反映 BLOCKED；產品代碼 0 修改，scoped 維持 **8／12**）。
- **Next（執行中）**：
  - **WWW-F05-B（治理短交易最小產品實作，RED → GREEN）**：已由暫代總監 `w6:p5` 正式放行並派發予唯一 Writer `w6:p4`。檔案白名單限 `src/polls/{repository,in-memory-repository,service,jury,types}.ts`、`tests/polls/g6-f05-fault-injection-red.test.ts`、`tests/integration/g6-f05-pg-concurrency.pg.test.ts`、`docs/launch-m2e-implementation.md`。
- **Blocked／未決事項**：
  - **M2D／F04（Spread Score）**：`SPEC_BLOCKED`（缺資料放行與查詢失敗回滾政策未核准，維持凍結）。
  - **真瀏覽器驗證**：`BLOCKED`（browser access host 不可用、Chrome／Brave 視窗 minimized；保留 `$env:TEMP/www-f06-browser-fixture.json` 四場景進程）。
  - **真實 PostgreSQL 整合驗證**：`BLOCKED`（`docker ps` exit 1，保留既有測試卷）。
  - **三類歷史孤兒**：維持未閉合（不加背景掃表或定時排程）。
  - **F07、F11**：待 F05-B 驗收閉環後依序評估可執行範圍。

### 最新裁示：F06 接受、F05-A 派發

1. Codex 核對 `launch-m2e-validation.md` 與合併回報後，接受 **F06 R1 PASS_SCOPED**。證據為驗證 AGY 獨立 13 場景 probe、G6/F06 38／38、導覽與日誌回歸 93 passed／1 skipped、typecheck/build exit 0；Codex 本次未重跑。真瀏覽器與真 PG 仍 BLOCKED，非發布驗收。累計 scoped **8／12**，不是發布完成率。
2. 下一票 **WWW-F05-A：治理短交易方案閉合＋故障注入 RED**，已派 writer `w6:p4` 與 validator `w6:p5` 直接閉環；暫不改產品。須處理 3＋2 並行漏開、跨理由席次協調、鎖序與有界等待、PG 23505 交易失敗語義，以及第五筆／第七張／第二輪開案故障與重試證據。
3. 三類歷史孤兒仍未閉合，不自造恢復政策、不加排程。PG 不可用明列 BLOCKED。兩人完成後合併通知 Codex 決定是否放行 F05-B；F05-A 不增加完成數。F04 SPEC_BLOCKED，F07/F11 未開工，未 commit／push／deploy。

以下保留前輪調度與退件歷史；當前狀態以本節最新裁示為準。

**最新調整（使用者要求節省 Codex 額度，取代下方兩人分工）**：AGY `w6:p4` 繼續唯一產品／測試 writer；新增 AGY `w6:p5`（使用者指定 Gemini 4 Argon）負責獨立驗證，獨占 `launch-m2e-validation.md`。兩者直接交接、退件、修正與重驗，完成或遇真正阻塞後合併通知 Codex `w6:p2`。Codex 僅最低限度派工、統合與維護 roadmap，不再自行跑驗證或持續輪詢。當前仍限 F06 R1，不自動開下一票；既有凍結、隱私及未部署界線不變。已向兩者實際派發此安排，驗證 AGY 已進入 working。

使用者已明確恢復後續工作，改為僅 Codex 與 AGY 兩人協作。以下取代歷史停工狀態及後續四人分工，不改既有產品規則或發布門檻。

1. AGY（本輪 `w6:p4`）為產品與對應測試唯一 writer；Codex（`w6:p2`）負責統籌、獨立審查與驗收，獨占本 roadmap 與驗證報告。不再等待或派工給 Grok／OpenCode。
2. 首批恢復 WWW-M2E-A／F06。Codex 獨立 RED 基線為 8 failed／2 passed；AGY 首輪修復後，Codex 重跑 10 檔 34／34、typecheck/build 均通過。但錯誤路徑 probe 確認題目載入失敗仍可判定、指派 500 誤顯示登入，已退件 R1，不計完成。
3. AGY 已接收 R1 並進入 working。範圍包含安全指派投影、投票頁解耦、認證及本人指派限定的 `/jury` 清單與 `/jury/:pollId` 審理頁、已登入站內導覽，以及題目載入與安全錯誤處理。明確放行 implementation §3A 所需的本人清單查詢與導覽檔，取代舊段落的孤立網址方案；不新增推播、通知或徽章。瀏覽器目前受工具阻塞，詳見驗證報告。
4. F04 仍 SPEC_BLOCKED；F05 仍待方案閉合，不得採用已撤回的 duplicate 補跑。F07、F11 尚未開工。F06 經 Codex 審核後再串行推進可放行項目。
5. 驗收需兩輪安全投影、本人隔離、無席位與未登入處理、公開終局紀錄對照、相關測試、typecheck/build；瀏覽器與真 PG 證據分開記錄。作者測試不能替代獨立驗收。
6. 既有 dirty tree 保留。已接受範圍仍是 7／12，不是發布完成率；本輪未 commit／push／deploy，部署仍需另行授權。

## 執行進度（2026-10-30）

以下為後續執行紀錄；原 R2 審議基準與當輪唯讀聲明保留於後文，不代表此後沒有實作。

| 批次 | 責任與狀態 | 證據／限制 |
|---|---|---|
| WWW-M1A／F08、F09 | Grok 實作、AGY 獨立驗證；Codex 核對報告後接受 PASS_SCOPED | [驗證報告](./launch-m1a-validation.md)：相關測試、typecheck/build 通過；未做真實 DB 遷移。G3/G6 固定日期過期測試失敗另列，不能稱全庫通過 |
| WWW-M1B／F10 | Grok 實作、AGY 獨立驗證；Codex 核對報告後接受 PASS_SCOPED | [驗證報告](./launch-m1b-validation.md)：17 項指定測試與 typecheck/build 通過；mock／本地 server 範圍，真實 PG 失聯、實際進程訊號及部署排空仍待驗 |
| WWW-M2A／F01 | Grok 實作、AGY 獨立驗證；Codex 核對報告後接受 PASS_SCOPED | [驗證報告](./launch-m2a-validation.md)：36＋18 項相關測試、typecheck/build 通過；同桶、平手、重排與精度邊界有測試。前端 null 相容包含靜態走查及測試，不宣稱真瀏覽器驗收 |
| WWW-M2B／F02 | 初驗後退件 R1；Codex 核對四路守門順序與 AGY RED/GREEN 紀錄後接受 PASS_SCOPED | 修前 in-memory 2 failed；修後過期案例 5 passed、核心 97 passed（含該 5 項），type/build 通過。四路 guard 均已移至 expiry 狀態寫入之前，合法 title 過期對照保持；真實 PG integration 因未配置專用 www_test 仍 BLOCKED（exit 1），不能宣稱 PG 原子性已驗證。報告：[初驗／R1 重驗](./launch-m2b-validation.md) |
| WWW-M2C／F03 | 主持接受 R2 PASS_SCOPED；非發布驗收 | AGY 111 tests/type/build。提案人不得參與 approve／reject。已終局歷史案未改寫。M2C 當時真 PG BLOCKED。治理套件的真 PG 證據見 PG-R2 列。不開 M2D。報告：launch-m2c-implementation.md、launch-m2c-validation.md |
| WWW-M2D／F04 | SPEC_BLOCKED；產品凍結。草案已修，仍未核准、未實作 | 已刪除「高分大於等於 50 就禁止套用」。一律雙審下，分數只做鎖定、24h 重算與稽核標記，不擋合法停權校正，也不做常數 0 儀式。見 launch-m2d-policy-proposal.md |
| PG-R2 | 主持接受；不是新的 scoped 票，7／12 不變 | 六支治理 PG 套件 26／26，typecheck 與 build 通過。見 launch-pg-r2-validation.md。這是範圍證據，不是發布完成率 |
| WWW-M2E-A／F06 | PAUSED_BY_USER。RED 已寫，作者自跑 8 failed／2 passed。未獨立驗收，不計完成，不計入 7／12 | 產品未修。失敗是指派 `round`、畫面「第 N 輪」、投票頁掛載。公開終局紀錄的對照通過。AGY 尚未確認。下週再續，不在等待期間自行開工。見 launch-m2e-implementation.md 第 3A 節 |
| WWW-M2E／F05 | PAUSED_BY_USER。產品凍結。方案已修訂，未閉合，未實作 | 撤回 duplicate 補跑。改為第五筆檢舉與開案、第七張判定與結案／第二輪嘗試各成一段治理短交易。舊列限制見同檔第 3.3 節。不加排程、不改 5／7／5 |
| 已 scoped 驗收 | F01、F02、F03、F08、F09、F10、F12 共 7／12，約 58% | 這是已接受的範圍修補數，不是發布完成率。主持已接受 PG-R2 的 26／26 與 type／build。F04 仍 SPEC_BLOCKED。F05、F06、F07、F11 未完成。F06 的 RED 不是驗收。瀏覽器與其餘 PG 尚未驗 |
| 2026-10-30 收工 | PAUSED_BY_USER，下週再續 | 使用者當日叫停。不開後續批次。dirty tree 與 PG 容器保留。未 commit／push／deploy |

M1 的局部通過不等於整個 M1／上架門檻完成；受支援 runtime 候選、部署配置與真實環境證據仍待補。未 commit、push 或部署。獨立驗證者可依必要性擴充相關回歸，不受作者建議測試清單限縮。

F05、F06 的原始行號於 2026-10-30 重讀，仍落在同一段：檢舉寫入後才開案在 `service.ts` 535 之後，第一輪完成與第二輪開案在 `jury.ts` 102 與 111，指派回傳輪次在 `service.ts` 562，畫面輪次在 `poll-jury.js` 165 起。這些產品檔當日未改。同日收工狀態是 PAUSED_BY_USER。

結論：目前不可直接發布工作樹。沿用 v3 的 Node.js＋PostgreSQL 架構，先補結果展示、治理獨立性及可靠性缺口，再驗證部署，最後分別驗收邀請試營運與全面開放。

本文件是修改方向與驗收計畫，不是漏洞已修復或正式上架許可。本輪僅讀碼、討論與靜態檢查；只新增本交付文件，未修改產品程式、資料庫或原有未提交變更。

## 1. 審議狀態與證據基準

| 參與者 | Herdr 身分／分工 | 狀態 |
|---|---|---|
| Codex | w5:p1；主持、獨立核對、整合 | 同意本稿方向；不代表實作驗收 |
| Grok | w5:p2；投票、隱私、資料庫 | 已讀完整 R2，明確簽認，無實質反對 |
| AGY | w5:p4；部署、產品、營運 | 已讀完整 R2，明確簽認，無實質反對 |
| OpenCode | w5:p3；認證、治理、管理 | 免費額度耗盡，未完成最終複審；待簽認 |

使用者已明確同意先完成其餘三人審議，保留第四人待簽認。不得稱為四人一致通過。

Grok 與 AGY 的最終簽認原文均為：「同意 R2 Roadmap 方向與門檻；不代表實作或發布通過」。Grok 簽認留在本輪 TEMP 審議報告，AGY 簽認由 Herdr 終端讀回確認。本次簽認後只更新簽認狀態並明列下述既有 §10 禁止欄位，未更改實作方向。

1. 本輪基準 HEAD：`c08b80b`，分支畫面為 `fix/prelaunch-hardening`。起始已有 21 個已追蹤檔修改、9 個未追蹤檔，包含 G6 陪審與 `017_g6_poll_jury.sql`。這些不是本輪實作，也沒有被當成已驗收。
2. 規範來源：`AGENTS.md`、`www-project-agent-spec-v0.1.md`、已確認的 `www-project-community-governance-rules-v1.md`。歷史 Phase 文件只供追溯，不證明現況通過。
3. 本輪通過：`npm run typecheck`、`npm run migrate:check`、`git diff --check`。`migrate:check` 僅列出及讀取 17 份 SQL，不驗證 SQL 語法、實際套用或回滾。
4. 未執行：完整測試、build、資料庫整合／遷移、壓測、瀏覽器／真機、備份還原、部署。未讀取正式秘密，也未證實正式環境配置。
5. 本輪不提交、不推送、不部署。後續每張實作票須重新核對檔案行號與工作樹。

## 2. 已確認缺口與證據界線

| ID | 發現與現有證據 | 最小修改方向／驗收要求 |
|---|---|---|
| F01 | `src/polls/service.ts:779` 起，首頁依原始票數挑 `leading_option`；同桶仍分勝負，平手偏向先出現的選項 | 不得比結果層公開更多資訊。同桶、顯示精度不足及平手不指名領先；以安全顯示模型判斷，不能比較格式化字串代替數值邏輯。測試 99 票的 33/32/17/17 及平手；維持既有門檻 |
| F02 | `src/admin/correction-apply-target.ts:47` 能更新 `option_text`；`typo-guard.ts:43` 只驗證文字非空且不同，沒有證明不改語義 | 首發拒絕選項文字校正寫入，保留歷史 schema／紀錄；標題、說明校正仍須獨立人工核對 typo-only。不能新增 AI 語義預審；若日後要開選項純錯字校正，須另立明示規格決策 |
| F03 | `correction-decision-repository.ts:268` 首位 reject 即結案；第二人因非 pending 無法提交。`correction-audit-read-service.ts:143` 暴露 pending 案更新時間，結合狀態可推知先前 approve | 兩位獨立提交後才產生終局結果；分歧拒絕。所有 read／audit／queue 面向都要檢查活動時間、摘要與狀態旁路；不能只遮 UI |
| F04 | `spread-score-stub.ts:14` 固定 0、恆雙人，24h 欄位存在但 apply 流程未重算 | 現況不是單人放行，但仍欠規格。補規定的提交鎖定、逾 24h 重算、pre-apply guard；不可降低既有雙審或自創門檻 |
| F05 | `jury.ts:102` 完成第一輪與開第二輪分開；`service.ts:535` 檢舉提交後才開案；判定與結案亦分開；沒有相應恢復閉環 | 治理交易內原子更新或可重試、冪等的恢復作業；故障注入驗證。不得把治理工作塞入正式投票交易。人數不足 7 人維持原狀是規則，不是故障 |
| F06 | `jury.ts:111` 僅第一輪 upheld 才開第二輪；`service.ts:562` 與 `public/frontend/poll-jury.js:165` 回傳／顯示輪次；投票頁掛載審理 | 第二輪能推知前判斷，必須修。獨立審理入口，投票頁不推送評價；未提交者不可從 API、輪次、公告與可推知訊號得知前判斷 |
| F07 | `service.ts:529` 每日檢舉額度先 count 再 insert；席次資格查詢與指派分離 | 以真實 PG 並行測試重現並修正每日上限競態、抽樣／提交時資格競態；不降低 5 次、7 人、5 票門檻 |
| F08 | `safe-diagnostic.ts:9` 全域陣列持續 push；`scrubber.ts` 缺 `option_index` 防禦鍵 | 生產停用無界 sink 或限定上限；診斷固定允許欄位，不直接把既有 payload／PG error 寫 stdout。現行 vote-by-index 未寫選擇診斷，缺鍵不等於已洩漏 |
| F09 | `scripts/migrate.mjs:27` apply 缺 DATABASE_URL 仍 exit 0 | 改為明確非零失敗；區分僅檔案檢查與真實遷移。隔離資料庫測全新安裝、升級、重跑及失敗恢復 |
| F10 | `src/db/client.ts:15` 僅連線字串，缺顯式容錯／有界等待；`index.ts` 未處理 drain；`milestone.ts` 健康值為靜態 | 增加有界連線／查詢等待、安全錯誤處理與關機排空；保留存活探針，另驗證 DB readiness。這是可靠性缺口，不證明 PG 交易原子性失效 |
| F11 | `app.ts:59`、`production-credential-verifier.ts:66` 依預配憑證接註冊／登入；本輪未見一般自助註冊完整鏈 | 可規劃邀請試營運；不能宣稱一般民眾可自行註冊。全面開放另驗收帳號發放、登入、復原、撤銷與反濫用 |
| F12 | AGY 範圍驗收接受；計入 7／12，非發布完成率 | 即時數量鎖改為 001–017 必須在，且允許更多 `.sql`。歷史文件的 17 與安全契約保留。未改產品、schema、歷史文件 |

上述是讀碼證據；競態的實際觸發與修復效果仍須對應測試。未確認的正式環境風險不得寫成已發生事故。

## 3. 不重做及不可越過的邊界

1. 不改 v3 架構；本次不新增 Workers 轉接、Redis 非同步計數、AI 預審、資深裁決、創作者內容修改寬限、敏感分類開放。
2. 保留正式票 token＋分片計數同交易、伺服器 CSPRNG、8 shards；不改投票 token TTL、30／100／500 結果分層。不以選項方向、檢舉判斷或選項成長做投票前排序。
3. 已確認新版規則是資料齊全者取得正式投票身分；不擅加隱性管理員白名單或實名門檻。資料自述不代表已驗證一人一帳號。
4. 生產 Reference Answer 目前關閉，保持關閉。若未來保留內部路徑，仍遵守 Design B 與 BFCache 記憶體清理。
5. 行鎖不是顯式長時間表鎖。先以真實同題負載測吞吐、等待與交易長度，再決定是否調整 G8；不能為效能犧牲原子性。
6. TTL 清理不能順手做：須核對題目生命週期、規定的保存期限及防重票行為；不延長 TTL、不新增帶選項帳本，也不在仍可投票時刪掉唯一防重證據。
7. 不能把品質回饋宣稱成對 DB 操作者完全不可推知；少量收據配聚合可推出標籤。這與投票選項聯結不同，不新增標籤至收據。

## 4. 實作與發布順序

每個里程碑用證據結案，不用預估日期結案；下列 owner 是下一輪建議責任，不代表已派工實作。OpenCode 恢復前，不得把工作掛給它後當作有人負責。

| 階段 | 工作、依賴與建議責任 | 離開本階段的門檻 |
|---|---|---|
| M0：固定範圍 | Codex 統整候選清單、原工作樹保護、G0–G9 對照與未決治理契約；營運者提供 host／DB／TLS／operator 等非秘密身分資訊，秘密走帶外渠道 | 每項有 owner、唯一 writer、獨立 reviewer、驗收與回退方式。明訂 G6 納入且修好後發，或經產品明示接受的較小版本；不能直接部署目前 dirty tree |
| M1：先建立可驗證的基礎 | AGY 主責 F08–F10、受支援 Node LTS、版本固定與部署檢查；Grok 複核隱私。治理契約設計可並行 | 缺配置不假成功；診斷不無限增長；DB 失聯 readiness 拒絕流量，安全錯誤處理與停止寫入／排空有測試 |
| M2：補核心展示與治理 | Grok 主責 F01、F07 的設計／審查；恢復後的治理 writer 或另指定實作者處理 F02–F06；Codex 管整合入口 | 結果精度、雙人盲審、Spread Score、校正競態、G6 故障恢復通過隔離 PG 測試；未決契約不能以預設值偷偷實作 |
| M3：完整可營運候選 | 實作者補已承諾而未閉合的治理動作、緊急處理與 G7；AGY 準備部署包、非破壞遠端 smoke、排程、備份還原及回退 runbook | 全測／typecheck／build、真實 migration、新舊候選相容性、瀏覽器／真機 BFCache、完整使用者及管理流程有可追溯證據 |
| M4：隔離 staging | AGY／實際 operator 執行；Codex 獨立驗收，Grok 審閱資料流／日誌。僅在環境及部署操作另獲授權後執行 | production 模式、HTTPS、origin／cookie、可信代理、資料庫日誌／備份隱私、排程、還原、停止寫入與重試皆實測通過；沒有把本地 demo smoke 指向遠端 |
| M5：邀請試營運 | 指定人類 operator、事件聯絡人、一位校正提案者＋兩位不同獨立審查者；小規模憑證發放及撤銷 | 無未關閉隱私／投票／治理阻塞；邀請流程、完整 session 撤銷、有限流量容量、告警與停止條件實測。人力不足不降低審查標準 |
| M6：全面開放 | 一般註冊與帳號生命週期、反自動化／濫用、使用者隱私與保存說明、客服與營運容量；保持正式票等值 | 一般使用者不需手工 token 完成加入；復原／撤銷／濫用處置可操作；資料說明與實作一致；取得正式發布決策及部署授權 |

### M0 必須寫清的治理契約

1. 選項文字：首發拒絕寫入，包含新建請求及套用既有請求，不刪歷史紀錄。若有人主張允許純錯字，應先解決 AGENTS 特定禁令，不以一般 typo 允許條款繞過。
2. 陪審：不足 7 人不降低門檻、不自動成立或下架；第二輪未能成案、長時間未齊判定、完成後各理由對應的標記／可見性／校正動作，須有明示規則及恢復策略。不能由工程師臆造終局。
3. 透明與盲審：未提交者不可見前輪判斷；終局治理動作依 §10 公開。已執行緊急隱藏須留安全公開日誌並履行 24h 審查，不得藉盲審隱藏操作。日誌不含涉案原文、選項、票數、內部風險分數、檢舉人或陪審員身分。
4. 停權校正仍只走 `suspended → correction_pending → active`，內容、紀錄、狀態及公告同交易。其他緊急暫時隱藏與恢復不可借用校正捷徑；狀態語義不明即先釐清。
5. G7 的 10 分鐘零票撤回是狀態取消，不是發布後編輯內容；同一交易內檢查時間窗、正式票數為零及更新取消狀態，以與第一張票同時到達的測試證明守門。不改內容欄位，參考答案不算正式票，不提供新的內容編輯路徑。

## 5. 上架證據清單

| 門檻 | 必須取得的證據 |
|---|---|
| 候選可重現 | 固定 commit／artifact digest、受支援 runtime／依賴版本、明確 migration 清單及 applied 狀態；原 dirty tree 不遺失 |
| 基礎檢查 | `npm test`、`npm run typecheck`、`npm run build`、`npm run migrate:check`、`git diff --check`；目前沒有宣告 lint script，不虛報 lint 通過 |
| 真實 PG | 專案既有隔離 integration 方式；全新／升級／重跑 migration、同票重試、計數失敗回滾、收票與狀態變動競態；不得用 in-memory 測試代替 |
| 結果與前端 | 29/30/99/100/499/500 邊界、同桶／平手首頁；登入→資料→發題→投票→結果；桌面瀏覽器及手機 Safari／Chrome 的 pagehide／pageshow persisted、登出返回與錯誤重試 |
| 治理 | 兩人先各自提交、不相互見判斷；首位拒絕仍可收第二份獨立決定；audit 時戳不洩漏；兩輪席次排除與資格重驗；中斷後補開／結案不重複；不以 G6 已載入當通過 |
| 部署隱私 | production 拒絕偽造 X-User-Id、Reference Answer 仍關閉；proxy／WAF／APM／SQL statement、bind/error logging／稽核／備份與 WAL/CDC 等資料面不能重建 user-option。僅關 app logger 不足；未證實安全不得帶真實選票上線 |
| 反向代理 | 僅信任已知代理，邊界覆寫來源標頭；測試偽造 Forwarded／X-Forwarded-For、多客戶端及共享網路；不得把所有代理流量誤算同一配額 |
| 營運恢復 | 排程實際部署且可監測延誤；一致性備份同步保留 token／counter 狀態；隔離還原驗證及 RPO/RTO 實測；相容的程式回退、停止寫入／排空後再切版，不盲目還原舊 DB 丟掉新票 |
| 非破壞 smoke | 可讀探活與受控測試帳號寫入分開；遠端不得 TRUNCATE 真實資料；local smoke 目前有 www_test 防呆，不宣稱它已會清空 production |

資料庫、代理與備份檢查若發現能重建選擇的耐久資訊，立即保持 NO-GO、回報核心原則衝突；不能用「限制權限」或「只有管理員看得到」冒充已符合 Raw Option Linkage Ban。是否需要結構性調整須以實證另審，本稿不先否定 v3。

Node 20 已終止官方支援；部署不能沿用舊文件 `>=20` 作為足夠安全條件。選定仍受支援 LTS 的具體版本後跑相容性與安全檢查，不安裝系統級 runtime。來源：[Node.js 官方 EOL](https://nodejs.org/en/about/eol)、[官方發布時程](https://github.com/nodejs/Release)。

## 6. 日常管理與可延期工作

1. 僅維護本 Roadmap 的當前狀態、一份 operator runbook、一份必要規格決策索引；README 提供入口。歷史文件留作歷史，不因新增 migration 回寫成新的完成證據。
2. 每張票包含問題證據、影響、唯一 writer／檔案範圍、依賴、驗收命令、獨立 reviewer、回退及剩餘風險。`service.ts`、`repository.ts`、`server.ts` 等共享檔由同一 writer 串行整合，不讓多位同時編輯。
3. 狀態只用：未開始／已修改／已靜態檢查／已測試／已部署／待人工驗收。作者不能自行宣布最終驗收；沒有新的決策不再建立一整套 Phase 文件與文字測試。
4. 日常監控採固定代碼、route template、延遲／錯誤率／連線池與排程等最低必要聚合；不帶選擇、不帶可追蹤 actor 與 option 關係，也不記 raw body、SQL binds、原始 PG error。具體告警值先由 staging 負載測量決定。
5. 值班清單包含邀請／session 撤銷、積案與人力、緊急隱藏 24h 追蹤、備份／還原演練、依賴漏洞與 runtime 支援。保存／清理任務逐類依規格與隱私政策定義；不能把所有過期資料一律刪除。
6. 停止條件：可重建選擇、票數／token 不一致、盲審洩漏、越權修改、核心流程失效。先用經演練的部署層拒絕相關寫入並排空；必要時停止服務，不任意改票、刪票或用手工 SQL 繞治理。
7. 可延期：Workers 遷移、一鍵 CD、大型文件歸檔、未經測量的鎖／效能重構、Reference Answer 重開、帳號驗證獎勵、非必要徽章／動畫。自助註冊可晚於邀請試營運，但不能晚於宣稱全面開放。

## 7. 交叉反駁紀錄

| 議題 | 原意見 | 收斂方向與理由 |
|---|---|---|
| stdout 與 PG errors | AGY 建議直接輸出現有診斷／原始 PG error | Codex 反對擴大耐久資料面；AGY 接受固定安全欄位與部署資料流驗證 |
| 歷史 doc-tests | AGY 曾建議整批 skip | Codex 反對拆掉安全護欄；改逐項辨識過時斷言，AGY 接受 |
| G6 是否必須捨棄 | Grok／AGY 原建議首發排除 017 | Codex 主張可修好驗收後首發、保護原稿；兩位接受，禁止直接部署未驗收 dirty tree |
| 治理公告與方向 | Grok 原認為收票中的治理公告皆屬方向訊號 | Codex 引 §7／§10 反駁；Grok 收回全面禁止，改防止前輪判斷曝光及投票頁推送，不取消必要透明紀錄 |
| 基礎工程順序 | Codex 初稿先治理、後基礎 | AGY 要求基礎先行；採納 M1 前置，契約設計可並行 |
| health／關機／代理 | AGY 原措辭含假健康、必然全站429與交易破壞 | 改為 liveness 與 readiness 分工；代理為環境條件風險；未排空不等於 PG 原子性失效 |
| 還原與 RPO/RTO | AGY 原提錯誤 pg_dump 參數、假定單機無 PITR | 撤回不當指令與部署假設；依官方工具及實際還原演練驗證，不預先承諾數字 |
| Spread Score | 固定0容易被解讀成單人放行 | Grok 指出仍恆雙人；接受此事實，但規格重算／守門仍需補，不以保守 stub 當完整實作 |

## 8. 第四人恢復後的複審與本輪交付自查

OpenCode 恢復後先核對 F02–F07、M0 的治理契約、管理員 read/audit 側通道、提案與審核人員配置，以及本文件的全部發布門檻。須明確回覆接受或帶證據反對；本次額度耗盡不算棄權或同意，也不自動授權實作／發布。

1. 修改檔案：只有本 Roadmap；Grok 另在系統 TEMP 留一份審議交付報告以克服 Herdr 長輸出擷取限制，未修改專案程式。
2. 資料表與 API：本輪沒有新增或修改；原有未追蹤的 017／jury 不屬於本輪產物。
3. 隱私與完整性：沒有新增執行路徑或資料流；上線環境的日誌／備份安全尚未驗證，不聲稱現有系統全域合規。
4. 新增日誌／metrics／APM／錯誤 payload 自查（僅指本輪文件變更）：

   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

5. 本輪檢查及限制見 §1；尚無 runtime 修復／測試／部署成果。
6. 未 commit、未 push、未部署；本輪不以歷史發布授權替代新的執行授權。
