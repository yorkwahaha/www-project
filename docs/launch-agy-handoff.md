# WWW Project 獨立驗證交接報告（AGY Handoff）

- 報告日期：2026-11-02
- 交付角色：AGY (`w8:p3`，Gemini 3.8 Flash) 獨立驗收者
- 協同對象：Grok (`w8:p4`，Cursor Grok 4.7) 主製作；Codex (`w8:p1`) 調度主持與最終審查
- 專屬報告集：
  - [`docs/launch-f12-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f12-validation.md)
  - [`docs/launch-pg-validation-readiness.md`](file:///I:/Projects/WWW%20project/docs/launch-pg-validation-readiness.md)
  - [`docs/launch-m2d-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2d-validation.md)
  - [`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md)
  - [`docs/launch-f07-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-f07-validation.md)
  - [`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）

---

## 1. WWW-MVP-SIMPLE-POLICY-R1-20261102 最小規則（一次裁定）唯讀獨立審查與交接交付（2026-11-02）

- **驗收票號**：`WWW-MVP-SIMPLE-POLICY-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（獨占撰寫 `docs/launch-policy-decisions.md` 頂部一頁單一套 PROPOSED 決策表與 `docs/launch-grok-handoff.md`）；Codex (`w8:p1`) 調度主持與最終提請
- **審核標的**：
  - 核心決策文件：[`docs/launch-policy-decisions.md`](file:///I:/Projects/WWW%20project/docs/launch-policy-decisions.md) 頂部主表與短註（全部標記為 **PROPOSED／待批**）
  - 作者交接文件：[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
  - 規格基準：`AGENTS.md`、`docs/www-project-agent-spec-v0.1.md` §16–§17、社群治理規則 `docs/www-project-community-governance-rules-v1.md` §6–§9
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立審查結論**：**可審（VERIFIED_REVIEWABLE）**。經逐項獨立對照，作者文件恪守「單一預設、既有路徑、系統自動計算、不引人工算分或額外審查流程、不分套餐、全部 PROPOSED 待批」之要求，未發現任何具體矛盾、規格衝突或步數低報。未更動產品代碼、測試代碼、配置或資料庫；零 commit/push/deploy；scoped 維持 **8/12**；分類 **LOCAL_ONLY**，發布 **RELEASE_NO_GO**；D1–D4 維持未核准 PROPOSED。

### 1.1 D1–D4 逐項審查核驗表
| 決策項目 | 核心規則 | 獨立查核要點覆核 | 規格與紀律一致性判定 |
|---|---|---|---|
| **D1 (F04 Spread Score)** | `score = min(N, 100)`，`N` 為該題官方票合計。0 為有效零；缺值或例外整筆回滾。恆雙人審。`score >= 100` 記 `high_spread`。 | 1. 訊號僅限單一問卷層官方票加總，不查 `option_text` 或個別選項；<br>2. 0 與缺值清楚二分，失敗採 fail-closed 整筆回滾（提交不建請求、套用不改文字且零部分寫入）；<br>3. 24h 鎖定、7d 過期、pre-apply guard 完全保留；<br>4. 數值門檻為具體整數 `100`，不再「另議」；<br>5. 恆雙人審，`high_spread` 不擋合法停權校正；<br>6. 註明不採用 `option_text` 加權為提案取捨而非規格既定；<br>7. 管理員操作誠實載明仍需兩人各提交一次（無新步驟）。 | **PASS（無矛盾）** |
| **D2 (F05 分裂孤兒)** | 不背景修復舊分裂列。若遇具體舊列，另開隔離修復票處置。 | 1. 明確承認未經正式盤點，不得宣稱正式庫無舊列；<br>2. 承認 F05 不能因此算作完成，維持不加分（scoped 8/12 不變）；<br>3. 嚴禁排程掃描、背景 cron、清空或拒絕真資料；<br>4. 保留日後具體遇到時「另案隔離修復」路徑。 | **PASS（無矛盾）** |
| **D3 (F07 陪審與投票)** | 投票與陪審互不禁投；新判定需 `users.status === active`；舊判定與席次保留不替補；未滿 7 不造新終局、不自動解隱藏或停權；個資緊急路徑不關。 | 1. 維持已投票者不入席，不新增已入席者禁投正式票之限制；<br>2. 新判定提交增查 `active` 狀態以防停權被入座快照繞過（註明為提案而非規格既定）；<br>3. 舊判定與席次保留、不替補；<br>4. 誠實揭露停滯代價：未滿 7 票可無限期停滯，無超時解套；<br>5. 停權／隱藏狀態維持不自動解除；§9 個資緊急下架路徑保留。 | **PASS（無矛盾）** |
| **D4 (F11 憑證撤銷)** | 不補發、不換 `user_id`、無自助復原、無在線撤銷端點。人工撤銷依手冊五點全部執行。 | 1. 嚴禁換發新 `user_id` 避免同一人重複投票；<br>2. 無自助復原、無新在線撤銷 API；<br>3. 人工撤銷五點核對表完整：①鎖定同一 `user_id`、②同一 DB 交易置 `suspended` 並撤全部 session、③撤銷該用戶名下全部 Bearer、④重啟全部實例、⑤驗證撤銷完成後持舊 Bearer 或舊 Cookie 發出的後續受保護請求被拒（401，不含已經在執行中的請求，不含公開端點）且該用戶不再有未撤銷且未過期之 Bearer；<br>4. 明確宣告不可略去任一點，不可假稱「一鍵撤銷」；<br>5. 誠實載明執行中請求不被掐斷，只改 env 不算撤銷完成；不發真憑證、不碰正式庫。 | **PASS（無矛盾）** |

### 1.2 紀律與邊界核查
1. **主表篇幅與呈現**：主表精簡為單一表格，符合最多一頁規範；每項均具備一句規則、使用者與管理員操作步數、必須接受之代價，以及選定後最小實作檔案。
2. **邊界與隱私保護**：無任何破壞 MVP 三大原則或 Raw Option Linkage Ban 之提案；分數不進公開日誌，不影響 Wonder Flow / 投票前排名；未放寬雙人獨立審；未變更既有凍結邊界。
3. **無發布或門檻授權誤導**：文件反覆強調全部內容均為 **PROPOSED／待批**，簡化方向不代表門檻已核准，亦非發布授權；scoped 維持 **8/12**；發布維持 **RELEASE_NO_GO**。
4. **凍結與零執行**：產品、測試、遷移、依賴鎖檔完全凍結，本票未執行任何測試、容器、資料庫或構建命令；零 commit/push/deploy。

---

## 2. WWW-M3-LOCAL-CANDIDATE-R2-20261102 本機候選套件 R2 獨立封裝驗收、解壓還原與活庫動態驗證交付（2026-11-02）

- **驗收票號**：`WWW-M3-LOCAL-CANDIDATE-R2-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯一 R2 reviewer 及 PG／服務執行者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（提供 R2 archive、manifest、`r2-extract-runtime.mjs`，更新 `launch-local-candidate.md` 與 `launch-grok-handoff.md`）；Codex (`w8:p1`) 調度主持與最終審查
- **審核與執行標的**：
  - R2 候選套件產物：`I:\WinTemp\www-m3-local-candidate-r2-20261102\producer\www-m3-local-candidate-r2-20261102.tar.gz`（SHA256: `3579b46d342b09df5c58d981252c8da393b026a1e9f0cdbe740fee8675de43c9`，313,165 bytes，438 成員）
  - R2 Manifest：`I:\WinTemp\www-m3-local-candidate-r2-20261102\producer\manifest.json`（SHA256: `8b73aff618f77d6b8c2b99d7f351eb0be0524d71ee521bd0624a6a6636b91fc0`，110,874 bytes）
  - R1 候選套件（基準對照）：`I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\www-m3-local-candidate-r1-20261102.tar.gz`（SHA256: `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6`，312,970 bytes，438 成員，未覆寫保持凍結）
  - 獨立審查收據：
    * [`I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\r2-reviewer-receipt.md`](file:///I:/WinTemp/www-m3-local-candidate-r2-20261102/reviewer/r2-reviewer-receipt.md)
    * [`I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\r2-runtime-receipt.json`](file:///I:/WinTemp/www-m3-local-candidate-r2-20261102/reviewer/r2-runtime-receipt.json)
  - 舊票 npm-test 結構化收據補充：[`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\npm-test-summary.clean.json`](file:///I:/WinTemp/www-m3-live-db-runtime-r1-20261102/reviewer/npm-test-summary.clean.json)
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（R2 封裝還原於獨立目錄，並經真實生產模式 + 活體 PostgreSQL 測試，證實其具備本地動態啟動與基本保護能力；分類維持 `LOCAL_ONLY / RELEASE_NO_GO`；身份為 `HEAD+dirty` `c08b80b5...`，porcelain 126；Scoped 計數維持 8/12；D1–D4 維持未核准 PROPOSED；不等於正式發布授權；零 commit/push/deploy）

### 1.1 R2 封裝產物與獨立雜湊查核
- **Archive SHA256**：`3579b46d342b09df5c58d981252c8da393b026a1e9f0cdbe740fee8675de43c9`（313,165 bytes, 438 成員，MATCH）
- **Manifest SHA256**：`8b73aff618f77d6b8c2b99d7f351eb0be0524d71ee521bd0624a6a6636b91fc0`（110,874 bytes，MATCH）
- **R1 基準套件**：SHA256 `5bfe28bb...` 與 manifest `256c92fc...` 封裝後複查保持完全一致，未被覆寫。

### 1.2 R1 與 R2 精確成員差異查核
對照 R1 與 R2 兩套封裝內 438 個成員：
- **完全一致成員數**：435 個（位元組與雜湊 100% 相同）。
- **新增／移除成員**：0 個。
- **變更成員**：恰好 3 個：
  1. `LOCAL_ONLY_RELEASE_NO_GO.txt`：票號標記更新為 `WWW-M3-LOCAL-CANDIDATE-R2-20261102`，非執行紀錄。
  2. `dist/app.js`：由 `07be34e0...` 變更為 `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2`（`WWW_BIND_HOST` 實作 emit，與 live 驗收票完全吻合）。
  3. `dist/app.js.map`：`dist/app.js` 對應之 Sourcemap。
- **核心入口檔案**：`dist/index.js`（`b73fa43d...`）在 R1 與 R2 完全相同。

### 1.3 白名單與排除項目審查
- 經逐路徑正則比對，嚴格排除 `.env*`、真憑證、`.git`、`node_modules`、`tests/`、`docs/`、`logs/`、`*.pem`、`*.key`、`*.log`，違規數為 0。
- 成員全數位於合法根前綴：`LOCAL_ONLY_RELEASE_NO_GO.txt`、`dist`、`migrations`、`package-lock.json`、`package.json`、`public`、`scripts`。

### 1.4 全新目錄解壓還原與生產依賴安裝
- 解壓至全新獨立目錄 `I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\extract\`。
- 逐檔校驗 438 個檔案之 SHA256 與 bytes，全部匹配 manifest，mismatches = 0。
- 於解壓目錄執行 `npm ci --omit=dev --ignore-scripts --prefer-offline`，exit 0（added 14 packages, audited 15 packages in 698ms, 0 vulnerabilities）。完全不污染主 repo。

### 1.5 專用活庫狀態查核
- 沿用既有專屬容器 `www-m3-live-r1-20261102-postgres-1`（ID: `6ad374f70e21b976c312bf8ef925c2203bda39049d2669e6c126b8405094de11`），狀態 running/healthy，綁定 `127.0.0.1:55432`，資料卷 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata`。
- 執行前 psql 檢查核心業務表全為 0 行，未重建、未重置、未 TRUNCATE。

### 1.6 解壓目錄真入口活庫動態執行
- 執行命令：`node I:\WinTemp\www-m3-local-candidate-r2-20261102\producer\r2-extract-runtime.mjs --extract I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\extract --out I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\r2-runtime-receipt.json`
- **Exit Code**：**0**（`archiveDynamicallyPassed: true`）
- **網路套接字證據**：子進程 PID `69168` netstat 實測傾聽位址 `["127.0.0.1:38765"]`（100% loopback only）。
- **9 項 HTTP 端點驗證**：全部符合預期通過（`/health` 200, `/health/ready` 200, `/users/me` 401, `/users/me` 偽 header 401, `/polls/:id/reference-answer` 404, `/polls/:id/vote` 401, `/polls/:id/vote` 偽 header 401, `/polls/:id/vote-by-index` 401, `/polls/:id/vote-by-index` 偽 header 401）。
- **資料庫副作用審查**：核心業務表全數維持 0 行；`http_rate_limit_counters` 因視窗過期重設記錄 5 次寫入；`sideEffectsPass: true`。
- **進程收尾**：子進程 SIGINT 安全終止，PID 退出且連接埠釋放；`gracefulDrainClaimed: false`；容器與資料卷保持運行供檢。

### 1.7 舊票 npm-test 結構化收據補充
- 依總監指示，從前一票 raw 收據提取乾淨 plain JSON：`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\npm-test-summary.clean.json`（exitCode 0, 630 files passed / 3142 passed / 14 skipped / 3156 total, duration 12.37s）。PowerShell `ConvertFrom-Json` 語法驗證 exit 0。

---

## 3. WWW-M3-LIVE-DB-RUNTIME-R1-20261102 全新隔離活資料庫、001-017遷移、真入口生產服務動態驗收與全庫普通測試基準交付（2026-11-02）

- **驗收票號**：`WWW-M3-LIVE-DB-RUNTIME-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯一 Docker／PG／服務／普通 npm test 執行者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（提供 `compose.yml`、`live-db-runtime.mjs`、`npm-test.mjs` 與作者候選收據段落，經審查退件修復 volume Name 識別缺陷）；Codex (`w8:p1`) 調度主持與最終審查
- **審核與執行標的**：
  - 專案程式碼與構建產物：產品代碼 `src/`、測試 `tests/`、遷移 `migrations/`、設定與鎖檔 100% 凍結零修改；引用上票 `dist/index.js`（hashes: `src/app.ts` `3672b3c0...`、`dist/app.js` `08f5a10d...`、`dist/index.js` `b73fa43d...` 100% 吻合）
  - 作者提供之隔離 compose 與動態腳本：`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\producer\`（`compose.yml`、`live-db-runtime.mjs`、`npm-test.mjs`）
  - 獨立退件白名單與修復紀錄：[`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\defect-return-to-grok.txt`](file:///I:/WinTemp/www-m3-live-db-runtime-r1-20261102/reviewer/defect-return-to-grok.txt)
  - 獨立執行期收據：
    * [`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\live-runtime-receipt.json`](file:///I:/WinTemp/www-m3-live-db-runtime-r1-20261102/reviewer/live-runtime-receipt.json)
    * [`I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\npm-test-receipt.json`](file:///I:/WinTemp/www-m3-live-db-runtime-r1-20261102/reviewer/npm-test-receipt.json)
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（全新 Docker 專案 `www-m3-live-r1-20261102` 隔離啟動成功；全新容器 `www-m3-live-r1-20261102-postgres-1` 嚴格僅綁定 `127.0.0.1:55432:5432`，零碰 5432/5433；inspect 實證新卷 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata` 100% 全新且排除全部 6 個歷史卷，所有既有容器/卷保留不刪；對新庫套用 001 至 017 遷移 exit 0，`schema_migrations` 17 個版本 100% 吻合；啟動真入口 `node dist/index.js` production clean child env，子進程 PID `25200` netstat 證明 socket 僅有 `127.0.0.1:38765`；9 項 HTTP 請求完全符合預期：`/health` 200、`/health/ready` 200、`/users/me` 無論有無 X-User-Id 皆 401、`/polls/:id/reference-answer` 404 路由停用、`/polls/:id/vote` 與 `/vote-by-index` 無論有無 X-User-Id 皆 401；資料庫副作用查詢實證：`poll_vote_tokens`、`poll_option_vote_counters` 及其加總、`poll_reference_answer_tokens`、`users`、`polls`、`abuse_audit_events` 全數嚴格為 0 行，唯一寫入為 `http_rate_limit_counters` 記錄 5 次 `rate:poll_write`；進程退出確認 PID 退出且連接埠釋放，`gracefulDrainClaimed: false`；乾淨子環境全庫普通 `npm test` 執行 exit 0，630 files passed, 3142 passed, 14 skipped，共 3156 項；零 commit/push/deploy）

### 1.1 審查退件與白名單修復紀錄（Docker Volume Inspect 缺陷）
1. **阻擋缺陷發現**：
   - 作者初始提供之 `live-db-runtime.mjs` 在第 174 行與 224-230 行嘗試透過 `parsed[0]?.Id` 及 `volumeInfo?.Id` 取得 Docker Volume 識別碼。
   - 經實測 Docker Engine API，`docker volume inspect` 回傳 JSON 僅有 `Name`、`CreatedAt`、`Driver`、`Labels`、`Mountpoint`、`Scope`，**不存在 `Id` 欄位**（Docker Volume 之唯一識別碼即為 `Name`）。
   - 若不修正，`volumeInfo?.Id` 為 `undefined`，導致 `bindOk` 恆為 falsy，腳本將於啟動後無條件 exit 3 誤退。
2. **閉環退件與修復**：
   - AGY 於 `reviewer/defect-return-to-grok.txt` 提交精確白名單修復建議退回 `w8:p4`。
   - 作者 Grok 恪守白名單，僅修改 `I:\WinTemp\www-m3-live-db-runtime-r1-20261102\producer\live-db-runtime.mjs` 第 173-175 行與 224-230 行，將識別邏輯改為 `volId = parsed[0]?.Name || parsed[0]?.Id`，`node --check` exit 0 後交回 AGY。
   - 產品代碼、測試代碼、配置與遷移完全凍結零更動。

### 1.2 Docker 隔離環境與全新專屬資料庫驗證
| 檢驗項目 | 預期規範 | 實測值 | 判定 |
|---|---|---|---|
| **本機映像查核** | 需已有本機 `postgres:17-alpine`（不 pull） | `sha256:979c4379dd69...`（本機既有） | **PASS** |
| **資料庫連接埠隔離** | `127.0.0.1:55432` 啟動前無監聽，禁止 5432/5433 | 啟動前 netstat 查核為空，僅綁定 55432 | **PASS** |
| **Docker 專案與容器** | 專案 `www-m3-live-r1-20261102`，容器 `...-postgres-1` | 狀態 `running`，健康狀態 `healthy` | **PASS** |
| **容器通訊埠綁定** | `HostIp: 127.0.0.1`, `HostPort: 55432` | `HostConfig.PortBindings['5432/tcp'][0]` 吻合 | **PASS** |
| **資料庫卷全新隔離** | 卷 Id/Name 排除所有歷史卷（6 個） | 卷名稱 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata`，全新生成 | **PASS** |
| **歷史程序與容器保護** | 現存 4 個容器與 6 個卷完全保留不刪不碰 | 既有容器 `052f6c...`、`089219...`、`fa5330...`、`f235dd...` 完整無損 | **PASS** |

### 1.3 遷移套用（001–017）與 Schema 完整性查核
- **執行命令**：`node scripts/migrate.mjs`（在乾淨子環境中執行，僅注入 55432 DATABASE_URL 與 SYSTEMROOT）
- **遷移執行狀態**：**exit 0**
- **套用遷移清單**：
  * `001_phase0_schema_migrations.sql`
  * `002_phase1_poll_core.sql`
  * `003_phase2_reference_answer_tokens.sql`
  * `004_phase3_official_vote.sql`
  * `005_phase5c_public_feed_index.sql`
  * `006_phase6a_poll_visibility_archive.sql`
  * `007_phase6b_admin_correction_foundation.sql`
  * `008_phase54_public_lifecycle_foundation.sql`
  * `009_phase65a_creator_session_foundation.sql`
  * `010_phase66b_user_profile_foundation.sql`
  * `011_phase78_production_user_session_foundation.sql`
  * `012_phase177_quality_feedback_aggregate_foundation.sql`
  * `013_phase317_production_abuse_controls_foundation.sql`
  * `014_g3_poll_reports.sql`
  * `015_g4_quality_feedback_receipts.sql`
  * `016_g5_public_governance_events.sql`
  * `017_g6_poll_jury.sql`
- **Schema 驗證**：透過容器內 `psql` 執行 `SELECT version FROM schema_migrations ORDER BY version`，回傳之 17 個版本與檔案名稱 100% 嚴格一致，psql exit 0。

### 1.4 真入口執行期（`node dist/index.js`）動態驗證
- **啟動產物**：專案工作樹之 `dist/index.js`（SHA256: `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10`，與上票吻合）
- **子進程配置**：
  * `APP_ENV=production`
  * `PORT=38765`
  * `WWW_BIND_HOST=127.0.0.1`
  * `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55432/www_test`
  * `ADMIN_AUTH_CREDENTIALS_JSON=[{"token_sha256":"00000000...","admin_user_id":"00000000-0000-4000-8000-000000000000","role":"admin","permissions":[]}]`
  * 無使用者憑證，零繼承真實秘密。
- **套接字查核**：子進程 PID `25200`，經 netstat 查核傾聽清單為 `["127.0.0.1:38765"]`，100% 僅限 loopback。

### 1.5 HTTP 請求結果與活資料庫就緒狀態
| 請求目標 | 實測狀態碼 | 實測回應 Body | 預期規範 | 查核結果 |
|---|---|---|---|---|
| `GET /health` | **200** | `{"status":"ok","milestone":"phase-0-5b"}` | Liveness 健康 | **PASS** |
| `GET /health/ready` | **200** | `{"status":"ready"}` | **活資料庫連線就緒，Readiness 成功** | **PASS** |
| `GET /users/me`（無標頭） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 要求認證 | **PASS** |
| `GET /users/me`（偽 `X-User-Id`） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | **生產模式徹底無視 `X-User-Id`** | **PASS** |
| `POST /polls/:id/reference-answer` `{}` | **404** | `{"error":"NOT_FOUND","message":"Not found"}` | **生產模式路由層停用 Reference Answer** | **PASS** |
| `POST /polls/:id/vote` `{}`（無標頭） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 未登入投票阻斷 | **PASS** |
| `POST /polls/:id/vote` `{}`（偽 `X-User-Id`） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 生產模式投票無視偽造 Header | **PASS** |
| `POST /polls/:id/vote-by-index` `{}`（無標頭） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 未登入依序投票阻斷 | **PASS** |
| `POST /polls/:id/vote-by-index` `{}`（偽 `X-User-Id`） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 生產模式依序投票無視偽造 Header | **PASS** |

### 1.6 資料庫零副作用查核
請求結束後，透過 `psql` 直接查詢活資料庫各業務資料表計數：
- `poll_vote_tokens`: **0**
- `poll_option_vote_counters`: **0**（總 vote_count 和為 **0**）
- `poll_reference_answer_tokens`: **0**
- `users`: **0**
- `polls`: **0**
- `abuse_audit_events`: **0**
- `http_rate_limit_counters`: 記錄 5 次 `rate:poll_write`（分別對應 1 次 POST reference-answer、2 次 POST vote、2 次 POST vote-by-index；此為 IP 頻率限制寫入，非業務副作用，且絕無 option_id 或 user 聯結欄位）。
- **查核判定**：**PASS**（正式投票與參考答案等核心業務表嚴格維持零副作用）。

### 1.7 進程收尾與資源保留
- **子進程終止**：發送 `SIGINT`，PID `25200` 正常退出，exitCode 為 null，`pidGone: true`，`portGone: true`，`ownPidStillListening: false`。
- **排空宣告紀律**：`gracefulDrainClaimed: false`，不假稱未驗證之優雅排空。
- **容器保留供檢**：容器 `www-m3-live-r1-20261102-postgres-1` 與卷 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata` 保持運行以供總監審查；絕無使用 `taskkill /IM` 或按名稱 kill，未動任何歷史容器。

### 1.8 普通 `npm test` 全庫基線獨立執行紀錄
因上一票 `WWW-M3-BIND-HOST-R1-20261102` 引入了 `src/app.ts` 之修改與新測試 `tests/http/app-bind-host.test.ts`，本票依派工要求重新建立完整普通 `npm test` 基線：
- **執行命令**：`node "I:\WinTemp\www-m3-live-db-runtime-r1-20261102\producer\npm-test.mjs" --out "I:\WinTemp\www-m3-live-db-runtime-r1-20261102\reviewer\npm-test-receipt.json"`
- **子環境配置**：完全清除 `DATABASE_URL`、`ADMIN_AUTH_CREDENTIALS_JSON`、`USER_AUTH_CREDENTIALS_JSON`、`PGPASSWORD`。
- **測試範疇**：沿用 `vitest.config.ts` 預設排除 `tests/integration/**`。
- **實測總數統計**：
  * **Test Files**: **630 passed (630)**（上一票基線為 629，新納入 `tests/http/app-bind-host.test.ts` 成為 630）
  * **Tests**: **3142 passed | 14 skipped (3156)**（上一票基線為 3134 passed，新通過 8 項測試成為 3142 passed；14 項 skip 維持原樣，未改 assert/skip 湊綠）
  * **Duration**: 12.37s
  * **Exit Code**: **0**
- **合規判定**：**PASS**（不硬鎖舊 629 數字，照實記錄 630 / 3142 / 14 之最新真實全套基準；未執行額外 integration/smoke/壓力測試）。

---

## 4. WWW-M3-BIND-HOST-R1-20261102 真入口 loopback 綁定與執行期負控制獨立驗收交付（2026-11-02）

- **驗收票號**：`WWW-M3-BIND-HOST-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯一真入口 runtime 獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（修改 `src/app.ts` 白名單、新增目標測試、執行 RED->GREEN、typecheck、build、產出 hashes 與 handoff）；Codex (`w8:p1`) 調度主持與最終審查
- **審核與執行標的**：
  - 作者代碼修復：[`src/app.ts`](file:///I:/Projects/WWW%20project/src/app.ts)（以私有 `listenOnRequestedHost` 封裝兩個 factory 之 `server.listen`，讀取 `WWW_BIND_HOST`）
  - 作者目標測試：[`tests/http/app-bind-host.test.ts`](file:///I:/Projects/WWW%20project/tests/http/app-bind-host.test.ts)
  - 作者單元驗證日誌：`I:\WinTemp\www-m3-bind-host-r1-20261102\producer\logs\`
  - 作者交接與收據：[`docs/launch-local-candidate.md`](file:///I:/Projects/WWW%20project/docs/launch-local-candidate.md) 本票段、[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md) 本票段
  - 作者提供之真入口驗證腳本：`I:\WinTemp\www-m3-bind-host-r1-20261102\producer\dead-db-runtime.mjs`
  - 獨立執行期收據：`I:\WinTemp\www-m3-bind-host-r1-20261102\reviewer\runtime-receipt.json`
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（動態真入口驗證完全通過：白名單嚴格限定 `src/app.ts` 兩處 listen；未設或 trim 後空白維持原 `server.listen(port)`；設值時呼叫 `server.listen(port, host)`；未改 index、未增第二 HOST 鍵；單元 RED exit 1 實證缺口，GREEN 15 測試 exit 0，typecheck 與 fresh build 各 exit 0；新 build 雜湊 `src/app.ts`、`dist/app.js`、`dist/index.js` 100% 吻合；原凍結 archive `5bfe28bb...` 與 manifest `256c92fc...` 維持凍結；獨立執行真入口 `node dist/index.js` 乾淨子環境無秘密繼承；55432 先行證明未監聽；子進程 PID `49332` netstat 實證傾聽位址嚴格且僅有 `127.0.0.1:38765`；6 項 HTTP 負控制全數通過；子進程終止後確認 PID 退出與連接埠釋放；`gracefulDrainClaimed: false` 不假稱優雅排空；零影響其他程序/容器/歷史卷；零 commit/push/deploy）

### 1.1 原始碼白名單與相容預設查核
1. **白名單精確恪守**：
   - 產品代碼修改僅限 [`src/app.ts`](file:///I:/Projects/WWW%20project/src/app.ts)，修改行數為 +15 / -2。
   - 將 `createApp` 與 `createAppWithPollService` 之 `server.listen(port)` 替換為私有輔助函式 `listenOnRequestedHost(server, port)`。
   - 輔助函式僅讀取 `process.env.WWW_BIND_HOST`：
     * 若 `WWW_BIND_HOST` 未提供或 trim 後為空白字串，呼叫單參數 `server.listen(port)`，100% 保留現有相容行為與預設。
     * 若有具體非空字串，呼叫 `server.listen(port, host)`。
2. **無未授權擴散**：
   - 未修改 `src/index.ts`（進入點維持單純呼叫 `app.startHttpServer(port)`）。
   - 未引入第二個 `HOST` 環境變數鍵。
   - 未修改任何資料庫客戶端、認證中間件、路由、模型、錯誤類別或 package.json。

### 1.2 作者局部單元測試、型別與構建查核
| 查核項目 | 執行命令 | 作者日誌路徑 | 執行結果 | 查核結論 |
|---|---|---|---|---|
| **RED 目標測試** | `npx vitest run tests/http/app-bind-host.test.ts` | `I:\WinTemp\...\producer\logs\red-target-tests.log` | **exit 1** | 證實未修復前 address 為 `::`，缺口實存 |
| **GREEN 目標與相鄰測試** | `npx vitest run tests/http/app-bind-host.test.ts health-ready http-shutdown` | `I:\WinTemp\...\producer\logs\green-target-and-local.log` | **exit 0**（3 files / 15 tests） | 修復後 15 項測試全數通過 |
| **TypeScript 型別檢查** | `npm run typecheck` | `I:\WinTemp\...\producer\logs\typecheck.log` | **exit 0** | 型別完全清潔 |
| **Fresh Build** | `npm run build` | `I:\WinTemp\...\producer\logs\build.log` | **exit 0** | 成功編譯出新 `dist/` |

### 1.3 產物雜湊與凍結封裝邊界獨立查核
| 產物路徑 | 角色 | 預期 SHA256 | AGY 獨立驗證 SHA256 | 核實結果 |
|---|---|---|---|---|
| `src/app.ts` | 修復原始碼 | `3672b3c04b347beb5bad54cc3fbc970004b89f232de592f1a1adfbeec7268637` | `3672b3c04b347beb5bad54cc3fbc970004b89f232de592f1a1adfbeec7268637` | **MATCH** |
| `dist/app.js` | 編譯產物 | `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2` | `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2` | **MATCH** |
| `dist/index.js` | 進入點產物 | `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10` | `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10` | **MATCH** |
| `tar.gz archive` | 凍結候選套件 | `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` | 同左（未更動） | **FROZEN** |
| `manifest.json` | 凍結清單 | `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` | 同左（未更動） | **FROZEN** |

> [!IMPORTANT]
> 本票動態驗收之對象為專案工作樹之最新構建產物（新 build），**不是**原凍結 archive 之動態 PASS。原 archive 與 manifest 維持凍結。

### 1.4 真入口執行期（`node dist/index.js`）獨立驗證紀錄
- **執行命令**：`node "I:\WinTemp\www-m3-bind-host-r1-20261102\producer\dead-db-runtime.mjs" --out "I:\WinTemp\www-m3-bind-host-r1-20261102\reviewer\runtime-receipt.json"`
- **工作目錄**：`I:\Projects\WWW project`
- **執行狀態**：**exit 0**
- **啟動前檢查**：
  * 資料庫埠 `55432` 經 netstat 查核確認**無任何監聽**（防範碰撞現有庫）。
  * HTTP 埠動態分配選定非特權空閒埠 `38765`。
- **子進程環境配置（完全乾淨隔離）**：
  * `APP_ENV=production`
  * `PORT=38765`
  * `WWW_BIND_HOST=127.0.0.1`
  * `DATABASE_URL=postgres://preflight:preflight@127.0.0.1:55432/www_test`
  * `ADMIN_AUTH_CREDENTIALS_JSON=[{"admin_user_id":"00000000-0000-4000-8000-000000000000","token_sha256":"0000000000000000000000000000000000000000000000000000000000000000","role":"admin","permissions":[]}]`
  * `WWW_PG_CONNECTION_TIMEOUT_MS=5000` / `WWW_PG_READY_TIMEOUT_MS=2000`
  * `SYSTEMROOT`
  * 零繼承父進程之 DATABASE_URL，零繼承真實秘密憑證。
- **網路套接字證據（TCP Loopback Only 查核）**：
  * 子進程 PID：`49332`
  * 經 `netstat -ano -p tcp` 查詢該 PID 之所有 LISTENING 連線：
    ```text
    TCP    127.0.0.1:38765    0.0.0.0:0    LISTENING    49332
    ```
  * 實測傾聽位址清單（`locals`）：`["127.0.0.1:38765"]`。
  * **獨立判定：100% 僅綁定 loopback，零 `0.0.0.0`，零 `::`，無未授權外網暴露！**

### 1.5 HTTP 負控制與安全邊界獨立查核表
| 端點與請求條件 | 實測 HTTP 狀態碼 | 實測回應內容摘要 | 預期規範 | 查核結果 |
|---|---|---|---|---|
| `GET /health` | **200** | `{"status":"ok","milestone":"phase-0-5b"}` | Liveness 不依賴 DB 恆定 200 | **PASS** |
| `GET /health/ready` | **503** | `{"status":"unavailable"}` | 死庫負控制正常阻斷，無 SQL/連線字串洩漏 | **PASS** |
| `GET /users/me`（無 Authorization，無 X-User-Id） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 未登入要求認證 | **PASS** |
| `GET /users/me`（帶 `X-User-Id` 標頭） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | **生產模式徹底無視 `X-User-Id`，絕不回退** | **PASS** |
| `GET /creator/session`（帶 `X-User-Id` 標頭） | **401** | `{"error":"AUTH_REQUIRED","message":"User authentication is required"}` | 發起人會話無視 `X-User-Id` | **PASS** |
| `GET /admin/correction-audit`（帶無效 Bearer） | **401** | `{"error":"ADMIN_AUTH_INVALID","message":"Invalid admin credentials"}` | 拒絕偽造管理員憑證 | **PASS** |

> [!NOTE]
> 參考答案（`POST /polls/:id/reference-answer`）與正式投票（`POST /polls/:id/votes`）端點在死資料庫下會因缺少額度表回傳 500 錯誤，不可假充為業務 404 或 401 拒絕。該兩項端點之動態驗證明確保留至下一階段全新隔離活資料庫。

### 1.6 子進程生命週期收尾查核
- **終止信號**：對子進程 PID `49332` 發送終止信號。
- **進程退出確認**：`pidGone: true`（PID `49332` 已自作業系統進程表完全退出）。
- **連接埠釋放確認**：`portGone: true`（連接埠 `38765` 已無任何 LISTENING）。
- **殘留監聽確認**：`ownPidStillListening: false`。
- **排空宣告紀律**：收據明確標記 `gracefulDrainClaimed: false`，不因 Windows 平臺進程終止假稱 POSIX graceful drain 已驗證。
- **環境保護**：未執行全域進程清理，未中斷其他工作進程，現有 Docker 容器與資料卷完全未受影響。

---

## 5. WWW-M3-RUNTIME-PREFLIGHT-R1-20261102 啟動前置審核與 bind 缺口獨立驗收交付（2026-11-02）

- **驗收票號**：`WWW-M3-RUNTIME-PREFLIGHT-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（方案與 patch 提案唯一 writer：[`docs/launch-local-candidate.md`](file:///I:/Projects/WWW%20project/docs/launch-local-candidate.md) 前置段、[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md) 頂部、`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer\`）；Codex (`w8:p1`) 調度主持與最終審查
- **審核標的**：
  - 作者方案收據：[`docs/launch-local-candidate.md`](file:///I:/Projects/WWW%20project/docs/launch-local-candidate.md) 前置段、[`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer\preflight-plan.md`](file:///I:/WinTemp/www-m3-runtime-preflight-r1-20261102/producer/preflight-plan.md)
  - 最小 Patch 提案：[`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer\bind-host.patch`](file:///I:/WinTemp/www-m3-runtime-preflight-r1-20261102/producer/bind-host.patch)（僅 TEMP，未套用）
  - 待執行方案腳本：[`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer\runtime-preflight-plan.mjs`](file:///I:/WinTemp/www-m3-runtime-preflight-r1-20261102/producer/runtime-preflight-plan.mjs)
  - 獨立驗收收據：[`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\reviewer\runtime-preflight-receipt.md`](file:///I:/WinTemp/www-m3-runtime-preflight-r1-20261102/reviewer/runtime-preflight-receipt.md)
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（具體缺口成立且無改碼無法保證 127.0.0.1 結論一致；最小 patch 提案白名單嚴格限定 `src/app.ts`，空白 `WWW_BIND_HOST` 維持原 `server.listen(port)` 相容預設，`git apply --check` exit 0 未套用；方案腳本純規劃模式 exit 0，對現有 dist 執行在 listen 前精確拒絕 exit 3 零伺服器啟動；死資料庫負控制僅含非秘密占位與必要探針；參考答案 404 與未認證投票 401 明確標定需等下一票新隔離庫而非死庫 500；原候選 archive SHA256 `5bfe28bb...` 與 manifest SHA256 `256c92fc...` 100% 保持凍結未重打包；零啟服務、零連 PG、零建容器、零跑 test/build/smoke、零 commit/push/deploy）

### 2.1 真入口 `listen(port)` 缺少 `host` 參數之具體缺口獨立審計
1. **原始碼精確定位**：
   - `src/app.ts:86`：`server.listen(port);`
   - `src/app.ts:99`：`server.listen(port);`
   - `src/index.ts:68`：`const server = app.startHttpServer(port);`
   - 凍結候選產物 `dist/app.js:26, 76` 與 `dist/index.js:55` 均為未帶 host 之單參數 listen。
2. **Node.js 官方標準規範（Node v24 LTS）**：
   - 依據 Node.js 官方 API 規範（`net.Server.listen`）：省略 host 時，伺服器預設綁定至未指定位址（`::` 或 `0.0.0.0`），而非 loopback `127.0.0.1`。
   - Node.js 核心不存在任何全域 bind host 環境變數。
3. **現有配置能否無改碼保證 `127.0.0.1`**：
   - **不能（具體缺口成立）**。`PORT` 僅決定埠號，防火牆或系統配置不能代替程式級綁定保證。
   - 拒絕以測試自帶 `listen(0, '127.0.0.1')`、monkey patch / 攔截 `server.listen` 或 mock `checkReady` 冒充真入口能安全啟動。
4. **最小修復白名單與相容預設提案**：
   - 提案檔案：`I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer\bind-host.patch`。
   - 變更白名單僅限 `src/app.ts`，新增輔助函式 `listenOnRequestedHost`：當 `WWW_BIND_HOST` 空白或不存在時維持呼叫原 `server.listen(port)`；僅在有指定時呼叫 `server.listen(port, host)`。
   - `git apply --check` 驗證：**exit 0**。目前維持未套用狀態（產品原始碼 100% 凍結未改）。

### 2.2 後續可執行 Runtime 方案獨立核對表
| 核對項目 | 規格要求與邊界 | 方案實作覆核 | 核實結果 |
|---|---|---|---|
| **真進入點** | 候選封裝真實入口 | `node dist/index.js`（cwd: `I:\Projects\WWW project` 或解壓目錄） | **MATCH** |
| **必需環境變數** | `APP_ENV=production` | 強制鎖定生產模式，阻絕 `X-User-Id` 並關閉參考答案 | **MATCH** |
| | `DATABASE_URL` | 指向隔離測試庫，拒絕 5432、5433 或歷史容器/卷 | **MATCH** |
| | `ADMIN_AUTH_CREDENTIALS_JSON` | `src/http/admin-auth.ts:85` 強制必填，提供非秘密占位（64 個 0 雜湊） | **MATCH** |
| | `WWW_BIND_HOST` | 提案環境變數，設為 `127.0.0.1` | **MATCH** |
| | `WWW_PG_CONNECTION_TIMEOUT_MS` / `WWW_PG_READY_TIMEOUT_MS` | `5000` / `2000`，保護探針不懸掛 | **MATCH** |
| **排除環境變數** | 留空不設 | `USER_AUTH_CREDENTIALS_JSON`、`CREATOR_SESSION_ALLOWED_ORIGINS_JSON`、`LOGIN_SESSION_ALLOWED_ORIGINS_JSON` 等非必要變數 | **MATCH** |
| **生產 Auth 不回退** | `src/auth/user-auth-resolver.ts:50-59` | `mode: 'production'` 下不讀 `X-User-Id`，未認證回傳 401 | **MATCH** |
| **參考答案關閉** | `src/http/poll-routes.ts:89-92` | `mode: 'production'` 下路由層直接攔截回傳 404，不進入提交 | **MATCH** |
| **死庫負控制邊界** | 不依賴 DB 之負控制 | `GET /health` → 200；`GET /health/ready` → 503；`GET /users/me`（含/不含 `X-User-Id`）→ 401；`GET /creator/session` → 401；`GET /admin/correction-audit`（壞 Bearer）→ 401 | **MATCH** |
| **活庫依賴明確隔離** | 不以死庫 500 冒充業務拒絕 | 正式投票 401 與參考答案 404 依賴額度表，明確劃入下一票全新隔離庫，不以 500 混淆 | **MATCH** |
| **進程收尾與資料卷** | 自有 PID 安全終止 | 記錄 `child.pid`，終止信號確認進程退出與埠釋放；Windows 不假稱 graceful drain（`gracefulDrainClaimed: false`）；歷史容器與卷全數不動 | **MATCH** |

### 2.3 方案腳本實跑紀錄
- `node runtime-preflight-plan.mjs` → **exit 0**（`started: false, mode: 'plan-only'`，無啟動）
- `node runtime-preflight-plan.mjs --execute --cwd "I:\Projects\WWW project"` → **exit 3**（`started: false, reason: "dist/app.js cannot guarantee 127.0.0.1; refusing before listen"`，精確於 listen 之前拒絕）
- `git apply --check bind-host.patch` → **exit 0**（語法乾淨，維持未套用）

### 2.4 紀律與狀態確認
- 原候選 archive SHA256（`5bfe28bb...`）與 manifest SHA256（`256c92fc...`）維持凍結。
- 產品原始碼、測試、設定檔與依賴 100% 凍結未修改。
- Scoped 計數維持 **8/12**。
- D1–D4 政策方案維持未核准 PROPOSED。
- 本票零啟服務、零連 PG、零建容器、零生憑證、零跑 test/build/smoke。
- 保留 dirty tree，未執行 commit、push 或 deploy。

---

## 6. WWW-M3-LOCAL-CANDIDATE-R1-20261102 本機候選套件封裝與依賴還原獨立驗證交付（2026-11-02）

- **驗收票號**：`WWW-M3-LOCAL-CANDIDATE-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7 Extra High) 主製作（封裝唯一 writer：製作 TEMP 候選產物、維護 `docs/launch-local-candidate.md` 與 `launch-grok-handoff.md`）；Codex (`w8:p1`) 調度主持與最終審查
- **審核標的**：
  - 候選產物：`I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\www-m3-local-candidate-r1-20261102.tar.gz`
  - 候選清單：`I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\manifest.json`
  - 候選收據：[`docs/launch-local-candidate.md`](file:///I:/Projects/WWW%20project/docs/launch-local-candidate.md)
  - 作者交接：[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
  - 獨立驗證目錄：`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\`
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（分類：**LOCAL_ONLY**；發布判定：**RELEASE_NO_GO**；身份：**HEAD+dirty**，不是固定 commit，也不是 release；Archive SHA256 與 Manifest SHA256 100% 核實相符；Pre-extraction 455 entries / 438 files 安全無 zip-slip、無絕對路徑；嚴格排除 `.env*`、憑證、`.git`、`node_modules`、`tests`、`*.log` 與使用者資料；解壓至全新隔離目錄 `reviewer\extract` 逐檔比對 438/438 SHA256 及大小零漂移、零未登記檔案；與工作樹來源比對 package.json、package-lock.json、migrate.mjs、17 檔 migration SQL、53 檔 public 靜態資產 SHA256 100% 一致；364 檔 dist 產物對應 91 檔 src TypeScript 且無 sourcesContent 原始碼內嵌；在隔離目錄以未帶 DATABASE_URL 與憑證之乾淨環境執行一次 `npm ci --omit=dev --ignore-scripts` exit 0 成功還原生產依賴 `pg`；靜態語法檢查 `dist/index.js`、`dist/lifecycle-scheduler.js`、`scripts/migrate.mjs` 及模組解析均為 exit 0；Repo 原始工作樹與 author archive 零修改；零啟服務、零連 PG、零套 migration、零 commit/push/deploy）

### 1.1 核心產物雜湊與中繼資料獨立查核表

| 查核標的 | 項目 / 欄位 | 預期值（作者清單與交接） | 實測值（AGY 獨立計算） | 核實結果 |
|---|---|---|---|---|
| **候選壓縮包** | 檔案路徑 | `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\www-m3-local-candidate-r1-20261102.tar.gz` | 同左 | **EXISTS** |
| | SHA256 | `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` | `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` | **MATCH** |
| | 檔案位元組 | 312,970 bytes | 312,970 bytes | **MATCH** |
| | 成員檔案數 | 438 files (目錄 17，總條目 455) | 438 files (目錄 17，總條目 455) | **MATCH** |
| **候選清單** | 檔案路徑 | `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\manifest.json` | 同左 | **EXISTS** |
| | SHA256 | `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` | `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` | **MATCH** |
| | 來源指紋 SHA256 | `1c8125127217e8eb4bdeb8b9f7caa30169eb1c74feccc3e0d8bfb99b05b51ef8` | 同左 (164 個 repo 來源輸入) | **MATCH** |
| | 候選分類 | `LOCAL_ONLY` | `LOCAL_ONLY` | **MATCH** |
| | 發布判定 | `RELEASE_NO_GO` | `RELEASE_NO_GO` | **MATCH** |
| | 身份標識 | `HEAD+dirty` (HEAD `c08b80b5...`, 124 porcelain) | 同左 (not_a_fixed_commit, not_a_release) | **MATCH** |
| | 門禁狀態 | D1–D4: `NOT_APPROVED`; https/auth/proxy/backup/device: `NOT_PASSED` | 同左 | **MATCH** |

### 1.2 獨立安全防護與秘密排除驗收

1. **路徑安全防護（Anti Zip-Slip）**：
   - 遍歷 tarball 內全部 455 條目（438 檔案、17 目錄），無任何條目包含 `..`、`../` 或 `\..` 路徑穿透字元。
   - 無任何條目以 `/`、`\` 或 Windows 磁碟機代號（`C:` 等）開頭，均為標準相對路徑。
2. **秘密與禁用檔案排除（Exclusion Verification）**：
   - 經正規表示式全面掃描，確認 tarball 內**嚴格無**以下檔案：
     * 無 `.env`、無 `.env.*`（無環境變數秘密）
     * 無 `.git` 或 `.git/*`
     * 無 `node_modules` 或 `node_modules/*`
     * 無 `tests/` 或任何測試檔（非測試包）
     * 無 `*.log` 或日誌檔
     * 無 `*.pem`、`*.key`、`*.p12`、`*.pfx` 或任何金鑰憑證
     * 無 `docker-compose*.yml`
     * 無任何使用者資料、資料庫 dump 或測試 fixture
   - 內嵌 source map 查核：364 檔 dist 內所有 `.js.map` 均未內嵌 `sourcesContent`。
3. **安全解壓與逐檔雜湊核對**：
   - 解壓目的地為全新隔離子目錄：[`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\extract\`](file:///I:/WinTemp/www-m3-local-candidate-r1-20261102/reviewer/extract/)。
   - 逐檔 SHA256 查核：解壓後 438 個檔案之 SHA256 與大小，與 `manifest.archive.files` 逐一比對，達成 **438/438 100% MATCH**。
   - 額外檔案查核：解壓目錄內無任何清單未記載之雜質檔案（`extraFiles: 0`）。

### 1.3 依賴閉包、來源非漂移與執行期驗證

1. **工作樹來源非漂移覆核（Source Non-Drift）**：
   - `package.json`：解壓檔與 Repo 原檔 SHA256 100% 相同。
   - `package-lock.json`：解壓檔與 Repo 原檔 SHA256 100% 相同。
   - `scripts/migrate.mjs`：解壓檔與 Repo 原檔 SHA256 100% 相同。
   - `migrations/*.sql`：全部 17 支遷移 SQL 檔與 Repo 原檔 SHA256 100% 相同。
   - `public/**/*`：全部 53 個靜態頁面、腳本與樣式檔與 Repo 原檔 SHA256 100% 相同。
   - `dist/**/*`：共 364 檔編譯產物，與 Repo `src/` 內 91 支 TypeScript 檔（各產出 `.js`, `.js.map`, `.d.ts`, `.d.ts.map`）精確閉包對應。
2. **依賴還原實測（`npm ci --omit=dev --ignore-scripts`）**：
   - 執行目錄：`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\extract\`
   - 執行命令：`npm ci --omit=dev --ignore-scripts`
   - 執行環境：子程序環境中清空 `$env:DATABASE_URL` 與所有 `*_CREDENTIALS_JSON`、`*_ORIGINS_JSON`。
   - 執行結果：**exit 0**（`added 14 packages, and audited 15 packages in 711ms, found 0 vulnerabilities`）。
   - 安裝驗證：確認 `extract\node_modules\pg` 正確存在，且僅安裝正式執行期依賴。
   - 隔離保全：Repo 本身之 `node_modules` 毫無更動；亦未將安裝後之 `node_modules` 打包回 author archive（archive SHA256 保持不變）。
3. **靜態進入點解析與語法檢查**：
   - `node --check dist/index.js` → **exit 0**
   - `node --check dist/lifecycle-scheduler.js` → **exit 0**
   - `node --check scripts/migrate.mjs` → **exit 0**
   - 模組解析測試：`import { readShutdownDrainMs } from './dist/index.js'` 成功解析（回傳 `RESOLVE_OK function`），未觸發連線或服務啟動。
4. **本機 Node 與 npm 工具版本紀錄**：
   - 本機 Node.js：`v24.22.2`（Node 24 系列為目前 Active LTS；作者環境為同系列 `v24.22.1`）。
   - 本機 npm：`12.1.0`。
   - `package.json` 之 `engines.node`：`>=20`（未修改）。

### 1.4 獨立驗收收據檔案索引

- 驗收綜合報告：[`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\reviewer-report.json`](file:///I:/WinTemp/www-m3-local-candidate-r1-20261102/reviewer/reviewer-report.json)
- 依賴安裝日誌：[`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\npm-ci.log`](file:///I:/WinTemp/www-m3-local-candidate-r1-20261102/reviewer/npm-ci.log)
- 獨立驗證腳本：[`I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\verify.mjs`](file:///I:/WinTemp/www-m3-local-candidate-r1-20261102/reviewer/verify.mjs)
- Brain Scratch 鏡像保存：[`C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\m3-local-candidate-r1\`](file:///C:/Users/York/.gemini/antigravity-cli/brain/72d2aed7-0060-4fa4-9517-0b913c52e0d8/scratch/m3-local-candidate-r1/)

### 1.5 紀律與狀態確認

- 候選標籤維持 **LOCAL_ONLY / RELEASE_NO_GO**。
- 來源身份為 **HEAD+dirty**（HEAD `c08b80b532bcd372aa4f7827d74c2c746f3f8b69` + 124 筆 dirty porcelain），絕不冒充乾淨 commit 或 release。
- Scoped 計數維持 **8/12**。
- D1–D4 政策方案維持未核准 PROPOSED。
- 本票零啟服務、零連 PG、零跑 integration/smoke、零操作 Docker。
- 零 commit、push 或 deploy，保留 dirty tree。

---

## 7. WWW-G3-TEST-CLOCK-R1-20261102 測試時鐘修復獨立驗證交付（2026-11-02）

- **驗收票號**：`WWW-G3-TEST-CLOCK-R1-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7) 主製作（修復唯一 writer：僅修改測試時鐘，維護 `launch-local-baseline.md` 附錄與 `launch-grok-handoff.md`）；Codex (`w8:p1`) 調度主持與最終審查
- **審核標的**：
  - 白名單修改：[`tests/polls/g3-poll-report.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/g3-poll-report.test.ts)（`seedPoll` 與 `seedExtraPoll`）、[`tests/http/g3-poll-report-routes.test.ts`](file:///I:/Projects/WWW%20project/tests/http/g3-poll-report-routes.test.ts)（`seedReportablePoll`）
  - 交付文件：[`docs/launch-local-baseline.md`](file:///I:/Projects/WWW%20project/docs/launch-local-baseline.md) 附錄、[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
  - 獨立交接：[`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件）
- **獨立驗收判定**：**PASS_VERIFIED**（嚴格限制在兩支測試三處 seed 之 `closesAt` 修改為 `new Date(Date.now() + 86_400_000)`；固定業務時鐘 `now = 2026-08-23`、24h 建立時間與每日額度時鐘 100% 保留；全部斷言零弱化；產品原始碼 `src/` 100% 凍結零修改；重跑目標兩檔 exit 0，6 tests passed；重跑完整 `npm test` exit 0，629 檔全過，3134 passed，14 skipped 無增減；`git diff --check` exit 0；引用 G7 `typecheck`/`build` exit 0；未連線、無 PG/Docker/服務操作、未 commit/push/deploy）

### 2.1 獨立實跑紀錄與退出碼匯總

| 檢查項目 | 執行者 | 工作目錄 (cwd) | 完整命令 | 退出碼 | 檢查結果與數量 | 原始 Log 存放位置 |
|---|---|---|---|---|---|---|
| **目標 G3 測試修復重驗** | AGY | `I:\Projects\WWW project` | `$env:DATABASE_URL = $null; npx vitest run tests/polls/g3-poll-report.test.ts tests/http/g3-poll-report-routes.test.ts` | **exit 0** | Test Files: **2 passed (2)**；Tests: **6 passed (6)**（耗時 409ms） | [`I:\WinTemp\www-g3-test-clock-r1-20261102\target-tests.log`](file:///I:/WinTemp/www-g3-test-clock-r1-20261102/target-tests.log) |
| **空白與衝突檢查** | AGY | `I:\Projects\WWW project` | `git diff --check` | **exit 0** | 僅既有檔 LF->CRLF 提示，零空白錯誤，零合併衝突標記 | [`I:\WinTemp\www-g3-test-clock-r1-20261102\git-diff-check.log`](file:///I:/WinTemp/www-g3-test-clock-r1-20261102/git-diff-check.log) |
| **全庫測試基準回歸** | AGY | `I:\Projects\WWW project` | `$env:DATABASE_URL = $null; npm test` | **exit 0** | 耗時 10.64s。Test Files: **629 passed (629)**；Tests: **3134 passed, 14 skipped (3148)** | [`I:\WinTemp\www-g3-test-clock-r1-20261102\npm-test.log`](file:///I:/WinTemp/www-g3-test-clock-r1-20261102/npm-test.log) |
| **型別檢查** | 引用 G7 | `I:\Projects\WWW project` | `npm run typecheck` | **exit 0** | 產品與遷移未變，沿用 G7 exit 0 成果 | 見 G7 交付報告 |
| **專案建置** | 引用 G7 | `I:\Projects\WWW project` | `npm run build` | **exit 0** | 產品與遷移未變，沿用 G7 exit 0 成果 | 同上 |
| **遷移檔唯讀核檢** | 引用前票 | `I:\Projects\WWW project` | `npm run migrate:check` | **exit 0** | 遷移檔未變，沿用前票 exit 0 成果（17 檔） | 見 M3 交付報告 |

### 2.2 程式碼差異與邊界獨立審查

1. **白名單精確限制**：
   - `git diff tests/` 僅更動 2 檔共 3 行：
     * `tests/http/g3-poll-report-routes.test.ts:44`：`seedReportablePoll` 中 `closesAt` 改為 `new Date(Date.now() + 86_400_000)`。
     * `tests/polls/g3-poll-report.test.ts:26, 123`：`seedPoll` 與 `seedExtraPoll` 中 `closesAt` 改為 `new Date(Date.now() + 86_400_000)`。
   - 產品原始碼（`src/polls/validation.ts` 及所有 `src/`）：**完全零修改**。
2. **業務邏輯與斷言保全**：
   - 測試中的固定時鐘 `const now = new Date('2026-08-23T12:00:00.000Z')` 完全保留，供 `setUserCreatedAt`（使用者註冊滿 24 小時判斷）與 service 依賴注入使用。
   - 所有檢舉拒絕原因、格式、選項限制、每日額度等測試案例與斷言 100% 保留，零 skip、零放寬。
3. **全套測試數量與 Skip 覆核**：
   - 總測試檔數：629 檔全數通過（前票 627 passed, 2 failed）。
   - 總測試案例數：3148 案中 3134 passed, 0 failed, 14 skipped（前票 3129 passed, 5 failed, 14 skipped）。
   - 14 個 skipped 與前票完全一致，無任何新增或漂移。

### 2.3 紀律與計數確認

- 產品原始碼 100% 保持凍結。
- 零啟服務、零跑 integration/smoke、零操作 Docker 或 PostgreSQL。
- 測試子程序 `$env:DATABASE_URL = $null`，未繼承亦未暴露任何憑證。
- Scoped 計數維持 **8/12**。
- D1–D4 政策方案維持未核准 PROPOSED。
- 零 commit、push 或 deploy，保留 dirty tree。

---

## 8. WWW-M3-LOCAL-BASELINE-20261102 本地基線檢查收據交付（2026-11-02）

- **驗收票號**：`WWW-M3-LOCAL-BASELINE-20261102`
- **獨立檢查執行角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯一檢查執行者與獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7) 主製作（收據與失敗分類唯一 writer：[`docs/launch-local-baseline.md`](file:///I:/Projects/WWW%20project/docs/launch-local-baseline.md) 及 [`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)）；Codex (`w8:p1`) 調度主持與最終審查
- **受測工作目錄與 Git 狀態**：
  - cwd：`I:\Projects\WWW project`
  - HEAD Commit：`c08b80b532bcd372aa4f7827d74c2c746f3f8b69`
  - 工作樹狀態：保留既有 dirty tree（含前票 G7、F06、F07、M2D 相關修改，產品與測試原始碼於本票期間 100% 凍結未修改）。
- **獨立收據判定**：**RECEIPT_VERIFIED**（收據核實一致；`git diff --check` 與 `migrate:check` 均為 exit 0；`npm test` 原始紅保持紅，exit 1，不改代碼、不放寬斷言、不 skip 湊綠；引用 G7 之 `typecheck`/`build` exit 0；`package.json` 無 lint script 不虛報；全數失敗精準歸類；零修改產品/測試、零啟服務、零碰 PG/fixture、未 commit/push/deploy）

### 3.1 三項命令實跑紀錄與原始收據

| 檢查項目 | 執行者 | 工作目錄 (cwd) | 完整命令 | 退出碼 | 檢查結果與數量 | 原始 Log 存放位置 |
|---|---|---|---|---|---|---|
| **空白與衝突檢查** | AGY | `I:\Projects\WWW project` | `git diff --check` | **exit 0** | 僅有 LF->CRLF 轉換提示，零空白錯誤，零合併衝突標記 | [`I:\WinTemp\www-m3-local-baseline-20261102\git-diff-check.log`](file:///I:/WinTemp/www-m3-local-baseline-20261102/git-diff-check.log) |
| **遷移檔唯讀核檢** | AGY | `I:\Projects\WWW project` | `npm run migrate:check` | **exit 0** | `migrate: 17 migration file(s) validated; SQL was not applied`（只讀 `migrations/*.sql`，零資料庫連線、未執行 SQL） | [`I:\WinTemp\www-m3-local-baseline-20261102\migrate-check.log`](file:///I:/WinTemp/www-m3-local-baseline-20261102/migrate-check.log) |
| **單元與前端測試** | AGY | `I:\Projects\WWW project` | `$env:DATABASE_URL = $null; npm test` | **exit 1** | 耗時 11.33s。Test Files: **629**（627 passed, 2 failed）；Tests: **3148**（3129 passed, 5 failed, 14 skipped） | [`I:\WinTemp\www-m3-local-baseline-20261102\npm-test.log`](file:///I:/WinTemp/www-m3-local-baseline-20261102/npm-test.log) |
| **型別檢查** | 引用 G7 | `I:\Projects\WWW project` | `npm run typecheck` | **exit 0** | 沿用 G7 exit 0 成果（產品與測試未變，本輪不重跑） | 見 G7 交付報告 |
| **專案建置** | 引用 G7 | `I:\Projects\WWW project` | `npm run build` | **exit 0** | 沿用 G7 exit 0 成果（產品與測試未變，本輪不重跑） | 同上 |
| **Lint 檢查** | 檢核判定 | - | - | **無 Script** | `package.json` 無 `lint` script，如實記錄，不虛報 lint PASS | `package.json` |

### 3.2 5 項測試失敗精準定位與分類覆核

- **失敗檔案與案例**：
  1. `tests/http/g3-poll-report-routes.test.ts`（2 failed）：
     - `G3 poll report HTTP > requires auth in production and accepts an eligible report without echoing free text`
     - `G3 poll report HTTP > rejects extra option fields and invalid reasons`
  2. `tests/polls/g3-poll-report.test.ts`（3 failed）：
     - `G3 poll report service > stores a report without option fields`
     - `G3 poll report service > rejects incomplete profile, new accounts, creators, duplicates, and daily overflow`
     - `G3 poll report service > rejects invalid reason codes and overlong text`
- **失敗根本原因**：
  - 5 項失敗原因全部同源：`PollError: closes_at must be in the future when publishing`（`src/polls/validation.ts:35:11`）。
  - 這兩支測試檔於檔案頂部硬編碼了固定日期：`const now = new Date('2026-08-23T12:00:00.000Z')`，設定之問卷截止時間為 `closesAt = new Date(now.getTime() + 86_400_000)`（即 `2026-08-24T12:00:00.000Z`）。
  - 生產端發布問卷驗證邏輯 `src/polls/validation.ts:34-35` 嚴格要求：`input.publish && input.closesAt.getTime() <= Date.now()` 必須拋出 `PollValidationError('closes_at must be in the future when publishing')`。
  - 當前測試執行時間為 2026-11-02，已遠超測試中寫死之 2026-08-24 截止日，故生產端驗證正確擋下過期問卷。
- **分類判定**：**歷史測試時鐘硬編碼過期問題（Historical Fixed Clock Baseline Gap）**
  - **非產品功能回歸**：生產端發布檢核邏輯運作正常且符合規格。
  - **非未核准政策探索**：屬於既有 G3 檢舉測試之硬編碼時鐘過期，與 2026-10-31 總監在 G6 測試（`g6-poll-jury.test.ts` 等）所遇之「固定日期基線問題」完全同源。
  - **非環境問題**：測試無任何資料庫或外部依賴，純記憶體運行。
- **14 項跳過（Skipped）覆核**：
  - 均為既有歷史前端 checkpoint 標記跳過項（`phase-160` 1 項、`phase-223` 1 項、`phase-224` 1 項、`phase-227` 1 項、`phase-261` 1 項、`phase-262` 4 項、`phase-263` 4 項、`phase-194` 1 項），無任何新跳過項。

### 3.3 候選最小下一票白名單（本票零修改）

- 經分類確認，生產端契約完全無損，無須修改任何產品原始碼（`src/` 零修改）。
- 建議最小下一票修復白名單（候選，由總監 Codex 裁定派工）：
  - `tests/http/g3-poll-report-routes.test.ts`
  - `tests/polls/g3-poll-report.test.ts`
  - （僅校正此 2 檔之測試時鐘為動態或未來時戳，零產品修改，不放寬生產驗證斷言）

### 3.4 紀律與計數確認

- 全員產品與測試原始碼 100% 保持凍結。
- 零啟服務、零跑 integration/smoke、零操作 Docker 或 PostgreSQL。
- 測試子程序 `$env:DATABASE_URL = $null`，未繼承亦未暴露任何憑證。
- Scoped 計數維持 **8/12**。
- D1–D4 政策方案維持未核准 PROPOSED。
- 零 commit、push 或 deploy，保留 dirty tree。

---

## 9. WWW-F06-METADATA-AUDIT-20261102 靜態欄位與側通道獨立審查交付（2026-11-02）

- **驗收票號**：`WWW-F06-METADATA-AUDIT-20261102`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7) 主製作（靜態追溯唯一 writer：`launch-m2e-implementation.md` 第 15 節及 `launch-grok-handoff.md`）；Codex (`w8:p1`) 總監裁定
- **審核標的**：
  - 產品與序列化實作：`src/polls/service.ts`、`src/polls/repository.ts`、`src/polls/in-memory-repository.ts`、`src/http/poll-jury-routes.ts`、`src/http/server.ts`、`src/http/json.ts`、`src/governance/service.ts`、`src/governance/repository.ts`、`public/frontend/jury-page.js`、`public/frontend/poll-jury.js`
  - 作者交付文件：[`docs/launch-m2e-implementation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-implementation.md) 第 15 節、[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
  - 獨立驗收報告：[`docs/launch-m2e-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2e-validation.md) 本票新增段落
- **獨立驗收判定**：**PASS_VERIFIED**（全數通過聚焦靜態 trace：指派、清單、審理頁題目上下文、公開治理事件、POST 回應與錯誤本文均未洩漏輪次、案件 ID、席次 ID 或開案時間戳記；第一輪成立依治理規則不寫入公開治理事件，故第二輪未提交前查詢治理事件之空清單與第一輪進行中完全同構，無法藉此推知首輪結論；HTTP 標頭 `Date` 與 `Content-Length` 由通用中介層產出，無輪次旁路指紋；未發現任何需先修復之具體旁路缺陷；零修改產品/測試、零啟服務、零跑套件、零操作 PG/fixture、未 commit/push/deploy）

### 4.1 靜態追溯查核要點覆核

1. **指派端點（`GET /polls/:id/jury-assignment`）**：
   - Service 層（`src/polls/service.ts:573-577`）僅回傳 `{ assigned: true, poll_id, reason_code }`（未指派者回傳 `{ assigned: false }`）。
   - PG 實作（`src/polls/repository.ts:815-818`）內部查詢雖讀取 `case_id` 與 `round`，但映射至 API 回傳物件時完全丟棄。兩輪回傳鍵值與型別嚴格同構，無法推知輪次。
2. **清單端點（`GET /jury-assignments`）**：
   - PG 實作（`src/polls/repository.ts:791-804`）以 `c.opened_at, c.id` 排序選取 `rn = 1`，但最終 `SELECT` 與回傳物件僅含 `poll_id, title, reason_code`。
   - 抽樣防重規則（`src/polls/repository.ts:550-555`）保證同一使用者不可能被抽中同題之兩個案件，無多案件列表推論問題。
3. **問卷上下文端點（`GET /polls/:id`）**：
   - 審理頁（`public/frontend/jury-page.js:65-94` `fetchPollContext`）讀取之問卷資料屬問卷本體（`polls` 表），與陪審案件（`poll_jury_cases` 表）完全解耦。
   - 第一輪完成成立時（`src/polls/repository.ts:903-909`）僅更新 `poll_jury_cases`，問卷本體狀態、生命週期與發布時間戳 100% 保持不變。
4. **公開治理事件端點（`GET /polls/:id/governance-events`）**：
   - 治理規則（`src/polls/jury.ts:122-131`）明確規範：`round === 1 && outcome === 'upheld' ? undefined : ...`。第一輪成立時明確不建立、不寫入公開治理事件。
   - 因此在第二輪進行中（未結案前），針對當前理由不新增中繼事件。若同一 poll 有其他檢舉理由或歷史合法終局事件，清單不保證永久為空，但此屬合法公開之終局資訊；本項證據確立「當前首輪 upheld 不新增中繼事件」，未提交者無法藉此推知首輪結論。終局結果（第二輪完成或第一輪不成立）發布公開事件為公開治理規則要求，非進行中旁路。
5. **POST 判定送出與錯誤處理**：
   - 成功回傳 `{ recorded: true }`；錯誤回傳標準 `{ error, message }`，無輪次特徵。
   - 診斷日誌（`safe-diagnostic.ts:158-172`）為伺服器內部日誌，不流出至 HTTP 本文。
6. **HTTP 標頭與 ID 格式**：
   - `sendJson`（`src/http/json.ts:19-23`）設定 `Content-Type` 與 `Content-Length`；指派與清單另設 `Cache-Control: no-store`。Node.js 預設 `Date` 標頭為回應發出時伺服器時鐘，無自訂 `ETag` 或 `Last-Modified`。
   - PG 正式資料庫使用 `gen_random_uuid()`；先前 mock harness 之 `11111111-...` 為測試 fixture artifact，非正式 PG 行為。
7. **未知側通道標註**：
   - 統計計時（Timing）與常數時間（Constant-time）側通道依規範明確列為 **UNKNOWN**（未承諾亦未進行微秒級時序檢驗）。

### 4.2 紀律與計數確認

- 無需提出產品程式碼修復白名單，零修改產品與專案測試。
- 零啟服務、零跑測試、零碰 PG/fixture。
- Scoped 計數維持 **8/12**。
- D1–D4 政策方案維持未核准 PROPOSED。
- 零 commit、push 或 deploy，保留 dirty tree。

---

## 10. WWW-G7-WITHDRAWAL-R1 零票短窗撤回獨立驗收交付（2026-11-02）

- **驗收票號**：`WWW-G7-WITHDRAWAL-R1`
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者與唯一 PG 整合測試執行者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7) 主製作；Codex (`w8:p1`) 總監裁定
- **審核標的**：
  - 產品實作：[`src/polls/repository.ts`](file:///I:/Projects/WWW%20project/src/polls/repository.ts)（`cancelPoll`）、[`src/polls/in-memory-repository.ts`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts)（`cancelPoll`）
  - 作者測試：[`tests/polls/lifecycle-transition.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/lifecycle-transition.test.ts)、[`tests/polls/lifecycle-transition-source-guard.test.ts`](file:///I:/Projects/WWW%20project/tests/polls/lifecycle-transition-source-guard.test.ts)、[`tests/integration/official-vote.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/official-vote.pg.test.ts)
  - 交付文件：[`docs/launch-policy-decisions.md`](file:///I:/Projects/WWW%20project/docs/launch-policy-decisions.md)（G7 交付段）、[`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
- **獨立驗收判定**：**PASS_VERIFIED**（白名單內精確最小修復、同一 `polls FOR UPDATE` 交易內真實時鐘 `clock_timestamp()` 檢查、10 分鐘邊界守門、零正式票 `EXISTS` 守門且 counter/option-free、參考答案不計入、鎖等待超窗保護通過、vote-first/cancel-first 兩種鎖序 barrier 與副作用核驗全綠）

### 5.1 獨立全新 PostgreSQL 隔離環境查核實體數據

遵照總監指令與 `AGENTS.md` 規範，AGY 為唯一 PG 執行者，使用全新隔離專案與全新匿名卷，完全隔離既有環境：
1. **背景引擎喚醒**：啟動本機 Docker 後端程序 `com.docker.backend.exe`，成功連通 Docker API。
2. **既有容器與歷史卷安全核對（100% 保持不動）**：
   - 歷史容器：`08921966d630` (`www-f05f07-reverify-20261031-postgres-1`)、`fa5330e9e33a` (`wwwproject-postgres-1`)、`f235dd121aa4` (`open-webui`) 均維持不動，未刪除、未重建、未重置。
   - 歷史資料卷：`6953ec8a60d1...`、`ce841069f60e...`、`open-webui`、`n8n_data` 均安全保留，嚴格禁止執行會 `TRUNCATE` 的 helper。
3. **全新隔離容器配置與實體 Inspect 檢核**：
   - 專案名稱：`www-g7-r1-20261102`
   - 容器名稱：`www-g7-r1-20261102-postgres-1`（映像檔 `postgres:17-alpine`）
   - 連接埠綁定：`127.0.0.1:5433->5432/tcp`（嚴格限定本機 loopback，絕無公開暴露 `0.0.0.0`）
   - 全新資料卷：`cfe3ab0306b079d83dd57276c2a78453a13958456df8d271ef7b4dc1f70f05fe`（經 inspect 核對為全新唯一匿名卷，與歷史卷完全不同）
   - 初始狀態查核：執行 `psql -c "\dt"` 回傳 `Did not find any relations.`（乾淨庫存）
4. **遷移套用**：
   - 連線字串置於子程序環境：`postgres://postgres:postgres@127.0.0.1:5433/www_test`
   - 成功套用 `001_phase0_schema_migrations.sql` 至 `017_g6_poll_jury.sql` 共 17 支遷移腳本。

### 5.2 程式碼與架構核心合規審核

1. **鎖定順序與交易邊界**：
   - `cancelPoll` 於 `withLockedPoll` 內執行，先以 `SELECT ... FROM polls WHERE id = $1 FOR UPDATE` 鎖定問卷列。
   - 正式投票同樣在同一交易內以相同順序鎖定問卷列，並行競爭有明確鎖因果。
2. **時鐘精度與過期漏放防護**：
   - PostgreSQL 實作在取得行鎖後，以 `SELECT clock_timestamp() AS now` 取得當前真實時鐘，未採用交易起始點之 `NOW()`，徹底避免排隊等待鎖過久造成過期撤回漏放。
   - 10 分鐘邊界精確檢查：`publishedAt === null || publishedAt > now || now > publishedAt + 10 分鐘` 均拋出 `PollLifecycleConflictError` (409)。
3. **零正式票守門與隱私保護**：
   - 查詢使用 `SELECT EXISTS (SELECT 1 FROM poll_vote_tokens WHERE poll_id = $1) AS has_official_vote`。
   - 嚴格維持 Counter-Free、Option-Free、User-List-Free；不讀取選項 ID、不讀取 `poll_option_vote_counters`、不列出投票人。
   - 參考答案 token 不算正式票，不予阻擋。
4. **發起人權限與內容不變**：
   - 非發起人拒絕（`assertCreatorTransitionPoll` 拋 `POLL_FORBIDDEN`）。
   - 重複取消拒絕（拋 `ALREADY_CANCELLED`）。
   - 拒絕撤回時零副作用；更新時僅更動 `public_lifecycle_state = 'cancelled'`、`cancelled_at`、`updated_at`，題目、選項、分類、截止時間等內容欄位 100% 保持不變（符合 `AGENTS.md` §8 發布後發起人零編輯權規範）。
5. **白名單與範圍紀律**：
   - 未修改 `src/polls/service.ts`、未修改 HTTP 路由、未修改 `src/polls/errors.ts`。
   - 未新增任何資料表、Migration 或平行 API。
   - 正式投票 SQL、鎖、TTL、Shards 完全零修改。

### 5.3 測試驗證實跑紀錄與退出碼

| 項目 | 執行指令 (cwd: `I:\Projects\WWW project`) | 測試結果 | 退出碼 |
|---|---|---|---|
| **單元與來源守衛** | `npx vitest run tests/polls/lifecycle-transition.test.ts tests/polls/lifecycle-transition-source-guard.test.ts` | 2 files, 13 tests passed | **exit 0** |
| **型別檢查** | `npm run typecheck` (`tsc -p tsconfig.json --noEmit`) | 無型別錯誤 | **exit 0** |
| **建置** | `npm run build` (`tsc -p tsconfig.json`) | 建置成功 | **exit 0** |
| **G7 核心 PG 整合實跑** | `$env:DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5433/www_test"; npx vitest run --config vitest.integration.ts tests/integration/official-vote.pg.test.ts` | **9 tests passed** (耗時 12.58s，含鎖等待超窗實測 12.04s) | **exit 0** |
| **生命週期 PG 回歸** | `$env:DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5433/www_test"; npx vitest run --config vitest.integration.ts tests/integration/public-lifecycle-transition.pg.test.ts` | 6 tests passed | **exit 0** |
| **參考答案 PG 回歸** | `$env:DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5433/www_test"; npx vitest run --config vitest.integration.ts tests/integration/reference-answer.pg.test.ts` | 8 tests passed | **exit 0** |

#### G7 關鍵並行與邊界 PG 整合測試細部覆核：
1. **`vote-first` 競爭**：先行發起正式投票並在鎖定期間排入 `cancelPoll`。釋放鎖後投票成功（`voted: true`），取消被阻擋拒絕（`code: LIFECYCLE_CONFLICT`），投票 token 總數維持 1，計數器總數維持 1，問卷維持 `collecting` 且內容無損。
2. **`cancel-first` 競爭**：先行發起 `cancelPoll` 並在鎖定期間排入正式投票。釋放鎖後取消成功（`public_lifecycle_state: 'cancelled'`），投票因狀態非 collecting 拒絕（`POLL_VALIDATION: Poll is not collecting responses`），投票 token 總數為 0，計數器總數為 0，零副作用。
3. **`lock-wait window expiration`（退件後補齊）**：問卷建立時設定距 10 分鐘撤回窗僅餘 12 秒。Blocker 取得行鎖後，發起 `cancelPoll` 進入排隊。Blocker 維持鎖定直至資料庫 `clock_timestamp() > published_at + 10 分鐘`，再釋放鎖。`cancelPoll` 喚醒後以真實時鐘檢查判定已超窗，拒絕撤回（`LIFECYCLE_CONFLICT`），問卷狀態維持 `collecting`，證實不因交易起始時間點而漏放撤回。

---

## 11. WWW-POLICY-DECISION-PACKET-20261102 與 G7 審計獨立驗收交付（2026-11-02 局部退修核定）

- **驗收票號**：`WWW-POLICY-DECISION-PACKET-20261102`（含 `WWW-G7-EXISTING-PATH-AUDIT`）
- **獨立驗收角色**：AGY (`w8:p3`，Gemini 3.8 Flash) 唯讀獨立驗收者
- **協同對象**：Grok (`w8:p4`，Cursor Grok 4.7) 唯一決策索引撰寫者；Codex (`w8:p1`) 總監裁定
- **審核標的**：[`docs/launch-policy-decisions.md`](file:///I:/Projects/WWW%20project/docs/launch-policy-decisions.md) 及 [`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)
- **獨立驗收判定**：**PASS_VERIFIED**（四項政策決策邊界精確、行號引用無誤、未重開已完成實作、未把文件 PASS 冒充政策核准、核心隱私禁令落實、G7 既有路徑與缺口盤點無誤、候選最小修正方案可行）

### 6.1 四項待決政策修正後獨立核對

| 項目 | 規格來源行號 | 當前實作與證據層級 | 已定可直接工程處理 | 真正需使用者決策 | 建議方案 (PROPOSED) | 明確拒絕之違規方案 |
|---|---|---|---|---|---|---|
| **D1: F04 Spread Score** | `AGENTS.md:232-245, 249-267`；`src/admin/spread-score-stub.ts:11-18`；`docs/launch-m2d-policy-proposal.md:1-7, 38-40, 53` | 目前為 stub 0 分恆雙審；F04 維持 `SPEC_BLOCKED`（Roadmap L266） | 全校正恆雙人審、提交鎖定 24h、無選項聯結、題目層合計；0 檢舉或 0 官方票為有效 0 分非缺資料 | 必填欄位缺失或查詢異常時放行 vs 回滾；門檻數字核准 | 缺資料/查詢失敗即整筆回滾（Fail-Closed）；數字門檻未核准前維持凍結 | 常數 0 當完成；高分禁止套用；分數取消雙人審；分數進入排榜 |
| **D2: F05 歷史孤兒列** | `docs/launch-m2e-implementation.md:146-152, 156-157, 291-310`；`src/polls/jury.ts:120-149`；治理規則 L130 | 新開案與結案由治理短交易保護，PG 並行驗收已通過；尚未做正式盤點，不能斷言正式庫已存在這些列 | 新寫入均有原子短交易防護；不足 7 人不開案維持原狀 | 若將來發現 3 類潛在分裂情境，是否另開修復 | 不自動修復，亦不主動掃表盤點；新寫入由短交易回滾；未獲回覆前維持未核准 | 背景定時掃表、cron、強制超時結案、成案後補開或席次遞補 |
| **D3: F07 入座後行為** | 治理規則 L128-134；`docs/launch-f07-implementation.md:166-168, 176-179, 287-295`；`src/polls/service.ts:584-605`；`src/auth/user-auth-resolver.ts:145-150`；`src/auth/production-credential-verifier.ts:46-51` | 開案前抽樣排除投票人/檢舉人原子複核 (B2) 與額度 (A) 已實作且 PG 通過；判定函式不重查 status | 開案前一次寫滿 7 席合格者；成案後不遞補；5 票成立門檻；既有已寫入判定與席次維持保留 | 拆分為三個分開問題（不整包提案）：(1) 入座者判定前投正式票；(2) 既有判定與席次保留；(3) 停權/撤銷後判定 POST 處置 | 不提請整包核准；拆分後續影響；停權/撤銷由認證層或人工全撤銷阻擋，判定層不擅自自創終局 | 未經核准逕在熱路徑禁投；刪除判定或撤席；自創少於 7 票終局或遞補；以入座快照繞過停權與撤銷 |
| **D4: F11 憑證與撤銷** | `docs/launch-f11-assessment.md:19-21, 85-92, 138-152`；`docs/operator-invitation-runbook.md:209-216, 231-272, 290-297, 303-306` | 預配 Bearer 憑證、單會話登出；文件盤點已接受，非正式發證 | 同帳號同題以 `(user_id, poll_id)` 防重；完整人工撤銷須依手冊 §5–§6 同步作廢名下全部 Bearer、全部 DB session 並重啟全部實例 | 憑證遺失時是否允許同 user_id 換發；撤銷是否開發在線 API | 不換新 `user_id`；未獲核實標準前不換發；不新做在線撤銷；單純 env 重啟不算完整撤銷；未回覆前維持未核准 | 新 `user_id` 補發破壞防重；將 env 重啟視為完整撤銷；無差別清空審計表；本票發放真憑證或演練 |

### 6.2 G7 既有路徑審計與缺口定位（WWW-G7-EXISTING-PATH-AUDIT）

經 AGY 獨立檢視原始碼與測試，確認 G7 零票短窗撤回之既有路徑與待修缺口如下：
- **既有實作路徑**：
  - HTTP 路由：`POST /creator/polls/:pollId/cancel` 在 [`src/http/server.ts:438-439`](file:///I:/Projects/WWW%20project/src/http/server.ts#L438-L439) 註冊，由 `creatorPollRoutes.handlePostCancelCreatorPoll` 在 [`src/http/creator-poll-routes.ts:91-100`](file:///I:/Projects/WWW%20project/src/http/creator-poll-routes.ts#L91-L100) 處理。
  - Service 層：`pollService.cancelPoll(pollId, creatorId)` 在 [`src/polls/service.ts:373-378`](file:///I:/Projects/WWW%20project/src/polls/service.ts#L373-L378)。
  - Repository 層：
    - PostgreSQL：[`src/polls/repository.ts:1418-1438`](file:///I:/Projects/WWW%20project/src/polls/repository.ts#L1418-L1438) 使用 `withLockedPoll`（`SELECT ... FOR UPDATE`）鎖定 poll 列，檢查發起人、尚未取消且為 `collecting` 狀態後更新為 `cancelled`。
    - In-Memory：[`src/polls/in-memory-repository.ts:434-443`](file:///I:/Projects/WWW%20project/src/polls/in-memory-repository.ts#L434-L443) 具備同等狀態流轉邏輯。
  - 既有測試：[`tests/polls/lifecycle-transition.test.ts:28-51`](file:///I:/Projects/WWW%20project/tests/polls/lifecycle-transition.test.ts#L28-L51)、[`tests/polls/lifecycle-transition-source-guard.test.ts:6-19`](file:///I:/Projects/WWW%20project/tests/polls/lifecycle-transition-source-guard.test.ts#L6-L19)、[`tests/integration/official-vote.pg.test.ts:327-329`](file:///I:/Projects/WWW%20project/tests/integration/official-vote.pg.test.ts#L327-L329)。
- **與規格之缺口（Gaps）**：
  - 依據 `docs/www-project-community-governance-rules-v1.md:119-120` 與 Roadmap L349，取消必須滿足：(1) 發布後 10 分鐘內；(2) 零張正式票。
  - 目前 PG 與 in-memory 之 `cancelPoll` 均**未檢查** `now <= poll.published_at + 10 分鐘`，亦**未檢查** `poll_vote_tokens` 是否為空。
- **未來最小修復白名單（本輪零實作、未派工）**：
  - 修復僅限修改：`src/polls/repository.ts`、`src/polls/in-memory-repository.ts`、`tests/polls/lifecycle-transition.test.ts`、`tests/polls/lifecycle-transition-source-guard.test.ts`、`tests/integration/official-vote.pg.test.ts`。
  - 嚴格不改 `service.ts`、不改 HTTP 路由、不改 `errors.ts`、不新增平行 API。
  - 核心合規：不新增題目/選項編輯路徑，遵守 `AGENTS.md` §8 發布後發起人無修改權之規範。

### 6.3 執行紀律聲明
- 本輪完全為純文件獨立審核，零跑測試、零啟服務、零接觸 PG/fixture、零修改產品/測試/Migration/API，零 commit/push/deploy。
- Scoped 計數嚴格維持 **8/12**。

---

## 12. WWW-F06-BROWSER-R1-EVIDENCE 補證驗收交付（2026-11-02）

- **驗收票號**：`WWW-F06-BROWSER-R1-EVIDENCE`
- **獨立驗收判定**：**PASS_VERIFIED**（T2 治理事件 controls 與兩輪 DOM 結構同構比較全綠，退出碼 `exit 0`）
- **真實瀏覽器與事件控制補強核實**：
  1. **T2 DOM 結構實質同構比較**：使用 Chrome CDP 實際遍歷 Round 1 與 Round 2 `#jury-content-root`，節點數均為 20，`JSON.stringify(r1Skeleton) === JSON.stringify(r2Skeleton)` 為 `true`，證實兩輪 DOM 結構嚴格同構無洩漏。
  2. **T2 公開治理事件控制**：
     - 正控制（`terminalRejected`）：HTTP 200，1 筆 `community_report_jury / rejected` 公開事件，證實事件轉接真實有效。
     - 負控制（Round 2 中繼）：HTTP 200，0 筆事件，無中繼 `upheld` 洩漏。
     - Fail-Closed 防護：針對 500、404、Null/斷線、中繼 `upheld` 洩漏等 4 種異常場景均嚴格拒絕判定通過，消弭初驗腳本之邏輯缺口。
- **補證執行命令、工作目錄（cwd）與退出碼**：
  - 執行 cwd：`I:\Projects\WWW project`
  - 命令：`node "C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\run-r1-validation.mjs"`：**exit 0**
- **防護單元邊界與未實測側通道**：
  - 500、404、null body、合成 `upheld` 為 `verifyGovernanceEvents` 驗收函式之合成單元檢查輸入，非對活伺服器發送之網路故障。
  - 函式把任何 `action_code=upheld` 判定為負控制失敗，僅適用於第二輪進行中尚未終局之空事件檢查，非指終局成立不可公開（正控制為 `rejected`）。
  - DOM 同構比較涵蓋標籤、class、屬性與 option value。時間、adapter 補造之 `event_id`、回應 `Date` 標頭、問卷 UUID 等列為未驗側通道。
- **證據保存路徑（共 6 檔）**：
  - 補證目錄：[`I:\WinTemp\www-f06-browser-20261102\r1-evidence`](file:///I:/WinTemp/www-f06-browser-20261102/r1-evidence) 及 [`C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\r1-evidence`](file:///C:/Users/York/.gemini/antigravity-cli/brain/72d2aed7-0060-4fa4-9517-0b913c52e0d8/scratch/r1-evidence)
  - 補證報告：[`I:\WinTemp\www-f06-browser-20261102\r1-evidence\r1-validation-report.json`](file:///I:/WinTemp/www-f06-browser-20261102/r1-evidence/r1-validation-report.json)
  - 原初驗 26 檔證據目錄完整保留未覆寫：[`I:\WinTemp\www-f06-browser-20261102\evidence`](file:///I:/WinTemp/www-f06-browser-20261102/evidence)
- **邊界與限制**：
  - Scoped 計數維持 **8/12**，由總監 Codex `w8:p1` 裁定。
  - 零修改產品與專案測試；未 commit、push 或 deploy。

---

## 13. WWW-F06-BROWSER-20261102 獨立驗收交付（2026-11-02）

- **驗收票號**：`WWW-F06-BROWSER-20261102`
- **獨立驗收判定**：**PASS_VERIFIED**（7/7 核心場景真 Headless Chrome CDP 實測全綠，exit 0）
- **真實瀏覽器證據保存**：
  - 完整執行報告：[`I:\WinTemp\www-f06-browser-20261102\evidence\validation-report.json`](file:///I:/WinTemp/www-f06-browser-20261102/evidence/validation-report.json)
  - 渲染 HTML 與 PNG 截圖全集（共 26 檔，含 16 張 PNG、9 份 rendered HTML 及 validation-report.json）：[`I:\WinTemp\www-f06-browser-20261102\evidence`](file:///I:/WinTemp/www-f06-browser-20261102/evidence) 及 [`C:\Users\York\.gemini\antigravity-cli\brain\72d2aed7-0060-4fa4-9517-0b913c52e0d8\scratch\evidence`](file:///C:/Users/York/.gemini/antigravity-cli/brain/72d2aed7-0060-4fa4-9517-0b913c52e0d8/scratch/evidence)
- **7 項驗收項目核實**：
  1. `T1` 本人清單 → 審理可抵達：`/jury` 卡片點選跳轉真實抵達 `/jury/:pollId`，正確渲染題目、分類、檢舉理由與審判選單（`01_round1_list.png`、`02_round1_hearing.png`）。
  2. `T2` 兩輪盲審無前輪洩漏：Round 1 與 Round 2 DOM 嚴格同構，無輪次關鍵字、無得票率；API 回傳鍵值嚴格同構無 `round` 欄位；Round 2 公開治理事件中 Round 1 中繼 `upheld` 零洩漏（`03_round2_hearing.png`）。
  3. `T3` 非本人與 Guest 限制：Outsider 顯示「目前未被指派為本案陪審員」（`forms: 0`）；Guest 顯示「請先登入」且附前往登入按鈕（`forms: 0`）（`04_outsider_list.png`–`07_guest_hearing.png`）。
  4. `T4` 投票頁解耦：投票頁無 `#poll-jury-root`、無陪審組件、無陪審腳本引用（`08_vote_page_decoupled.png`）。
  5. `T5` 上下文失敗 Fail-Closed：GET 500 注入下顯示載入失敗與重試連結，無空白「審理問卷」佔位，無審判表單（`forms: 0`）（`09_context_fault_fail_closed.png`）。
  6. `T6` 錯誤分流：403/404/500/網路斷線均顯示載入失敗與返回清單，未誤報「請先登入」，與 401 嚴格區分（`10_err*_hearing.png`）。
  7. `T7` 成功判定送出與重複處理：選擇判定並送出，表單自動移除並渲染「已收到你的陪審判定。」；重複造訪轉為未指派提示無表單；重複 POST 嚴格拒絕回傳 `409 JURY_JUDGMENT_DUPLICATE`（`11_submit_before.png`–`13_submit_duplicate_revisit.png`）。

- **環境與邊界限制聲明**：
  - 測試使用 Grok 提供之隔離 in-memory 假身分伺服器（PID 55668，`127.0.0.1:64278–64287`），不碰 PostgreSQL。
  - 本證據不冒充正式認證、真實選民、真實選票或生產發布。
  - Scoped 計數維持 **8/12**（由總監 Codex `w8:p1` 裁定推進）。
  - F04 Spread Score、F05 歷史孤兒恢復、F07 中途失格政策、F11 憑證生命週期運維維持既有邊界與未決狀態，不擅自實作。
  - 保留 dirty tree，未執行 commit、push 或 deploy。

---

## 14. 歷史驗證狀態回顧（2026-10-31 前期交接）

- **WWW-M1A（F08、F09）**：`PASS_SCOPED`
- **WWW-M1B（F10）**：`PASS_SCOPED`
- **WWW-M2A（F01）**：`PASS_SCOPED`
- **WWW-M2B（F02）**：`PASS_SCOPED`
- **WWW-M2C（F03）**：`PASS_SCOPED`
- **WWW-F12**：`PASS_VERIFIED`
- **WWW-F05**：`PASS_SCOPED`（真 PG 並行案例通過；三類歷史分裂孤兒維持未閉合）
- **WWW-F07**：`PASS_SCOPED`（F07-A quota 3/3 PG、F07-B2 受控 token 注入 PG 案例通過；中途失格維持未決）
- **WWW-F11**：文件盤點與手冊交付完成

---

## 15. 自查與合規宣告（遵照 AGENTS.md §20）

1. **修改檔案**：
   - [`docs/launch-policy-decisions.md`](file:///I:/Projects/WWW%20project/docs/launch-policy-decisions.md)（由 Grok 獨占維護之頂部單一套 PROPOSED 主表與短註，含 D4 第 5 點 401 精確化描述）
   - [`docs/launch-grok-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-grok-handoff.md)（由 Grok 獨占維護之作者交接，含 D4 第 5 點 401 精確化說明）
   - [`docs/launch-agy-handoff.md`](file:///I:/Projects/WWW%20project/docs/launch-agy-handoff.md)（本文件：首節新增 WWW-MVP-SIMPLE-POLICY-R1-20261102 唯讀審查 VERIFIED_REVIEWABLE 結論及 D4 第 5 點 401 範圍文字對齊；歷史節次依序保留 R2 候選包驗收、活庫真入口驗證、loopback 綁定審驗、啟動前置審核、R1 候選包驗收、G3 測試時鐘修復、M3 基線收據、F06 靜態追溯、G7 取消路徑、歷史決策索引與 F06 真瀏覽器實測）
   - *（產品代碼 `src/`、測試 `tests/`、遷移 `migrations/`、配置 `config/`、`package.json`、`package-lock.json` 100% 凍結零修改；Roadmap 由 Codex 獨占維護）*
2. **新增或修改資料表**：無。
3. **新增或修改 API**：無。
4. **隱私與完整性檢查**：
   - 提案內容嚴格遵守三大 MVP 原則與 Raw Option Linkage Ban。
   - D1 分數計算僅讀取問卷層官方票加總，不讀取選項或個人標識；分數不入公開日誌，不進投票前排名。
   - 雙人獨立盲審、fail-closed 整筆回滾、24h 鎖定與 7d 過期機制完全保留。
   - D4 撤銷完成後之後續受保護請求 401 拒絕標準明確（不含執行中請求、不含公開端點）。未新增任何 user–option 聯結，未讀取或生成真憑證。
5. **日誌／metrics／APM／錯誤 payload 自查**：
   ```text
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
   ```
6. **執行的測試或驗證**：
   - 本票為純文件唯讀獨立審查與文字對齊，未執行任何伺服器啟動、PostgreSQL 連線、容器建立、建構編譯或測試套件（嚴格遵守本票零執行紀律）。
   - 逐項對照 `AGENTS.md`、agent-spec §16–§17、社群治理規則 §6–§9，確認作者主表、短註與交接文字無矛盾、無步數低報、無規格衝突。
7. **剩餘風險或待辦事項**：
   - D1–D4 全數標記為 **PROPOSED／待批**，靜候使用者一次整套裁定；未獲裁定前嚴禁開工任何實作票。
   - VERIFIED_REVIEWABLE 僅表示方案可供裁定，不等於政策或門檻已核准，亦非發布授權。
   - Scoped 計數維持 **8/12**。
   - 分類維持 **LOCAL_ONLY**，發布維持 **RELEASE_NO_GO**。
   - 歷史環境、R1/R2 候選包、收據與既有容器/卷均保持完整保留，不清理。
8. **是否執行 commit／push**：否，未執行 commit、push 或 deploy。保留現有 dirty tree。