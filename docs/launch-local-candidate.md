# 本機候選套件收據

<a id="r5-no-vote"></a>

## R5（2026-12-02）｜無票候選與隔離還原

適用範圍為 **LOCAL_ONLY / NO_VOTE_ACCEPTANCE / RELEASE_NO_GO**。使用含個資頁修正的工作樹，基底 `9a9d1e0`。正常 DB 應用入口固定停收，沒有環境變數可以重開。投票頁顯示暫停訊息，兩條正式票 API 及參考回答 API 在讀 body、驗證身分、限流及寫入之前回 503。此保護位於應用入口；資料庫層仍保有舊計票程式。請使用新建無票資料庫及這份封裝，不要改用舊版服務、預填票的 demo 或逕行呼叫 repository。

| 封裝證據 | 結果 |
|---|---|
| 位置與大小 | `I:/WinTemp/www-r5-no-vote-20261202/www-no-vote.tar.gz`，320,786 bytes，438 個檔案 |
| 執行包 SHA-256 | `c18d9ae428434b9a2891a099caf89588019401dc8f951f2356dbb1580afa572b` |
| 來源包 SHA-256 | 同目錄 `source.tar.gz`，`f5e4f6a688547bfc8bafd0da8d6fa53496f4e68e4dab49e1bee19743ad3b1004` |
| 清單 SHA-256 | 同目錄 `manifest.json`，`119a742a27d9477795b461072a65bc7723f54b82add262e7007e405962d82ff7` |
| 重現性 | 兩次在不同暫存目錄依 lockfile 安裝、編譯及試跑，執行包、來源包與清單逐位元相同。Node v24.22.3，npm 12.2.3。解壓後重新安裝執行依賴，演練前後核對 438 個檔案。 |

1. **重建與核對。** 從此次工作樹執行 `python scripts/package-no-vote.py <新的輸出目錄>`。部署端先以獨立取得的上述雜湊核對，再解壓並執行 `npm ci --omit=dev --ignore-scripts`。使用空白隔離 DB 按現行手冊設定環境，執行 `npm run migrate`、`npm start`。從工作樹對已知目標執行 `node scripts/check-no-vote.mjs <HTTPS來源>`，只發匿名 GET、使用憑證驗證、禁止重導。對未確認的遠端不要使用本機 demo 或寫入式 smoke。
2. **已測試。** 一般測試 631 檔、3,172 項通過、14 跳過。隔離 PostgreSQL 實施三張票表的寫入阻擋後，16 個無票整合測試檔、50 項通過，涵蓋註冊、個資、Session、限流、排程、盲審與治理。typecheck、build、17 個遷移檔檢查通過。應用包在新庫實際套用並重跑遷移。
3. **HTTPS 與停止服務。** 來源、還原兩庫分別從解壓包正常啟動並驗證憑證。每庫以匿名及合成憑證各走三條提交入口，12 次皆回固定 503。投票限流列始終為零。兩庫各做 32 次 readiness，並行 8，單機 p95 分別 33、28 ms。停應用後代理回 502，重啟恢復 200。這組量測只涵蓋 readiness，不代表使用者業務流量容量或值班人員告警送達。
4. **瀏覽器與還原。** Chrome 158 在登入後返回個資頁會重新讀取，登出返回後兩欄清空、API 回 401。Windows WebKit 驗證登出後返回與在個資頁直接登出；同一條 HTTPS 連線在維護期間仍可讀，受阻寫入回 503。全新 PostgreSQL 17 的實體備份保有兩個合成帳號，只含備份前的中性標記。來源額外的標記未進副本。還原後 17 個遷移、正式 token／分片計數列／參考 token 各為零，服務可重新啟動。備份耗時 196 ms，啟動還原庫至完成資料核對 738 ms，皆為本機記憶體磁碟。憑證私鑰及本次容器已移除。
5. **原始證據。** `I:/WinTemp/www-r5-qa-20261202/` 有 `receipt.json`、`neutral-suites.json`、`chrome-profile.json`、`webkit-independent.json`、`display.json` 及演練程式。外部 staging、代管備份、真正告警與人員簽核尚待提供。[設計審查](./official-vote-storage-design.md) [公開營運準備](./public-launch-readiness.md)

<a id="scheduler-timer-rehearsal"></a>

## R4（2026-12-02）｜無票排程的暫停、補跑與失敗恢復

在 WSL Ubuntu 的 systemd 255 建立暫時性使用者 timer，由它定時啟動 R4 的 `node dist/lifecycle-scheduler.js --limit 1`。核對候選包 438 個檔案，使用全新、無對外網路的 PostgreSQL 17.10 測試庫並套用 17 個遷移。兩題均無選票。下列 2 秒週期僅供本機演練。

| 實際操作 | 獨立觀察 |
|---|---|
| 暫停後排空 | 第一個排程批次確實在等測試問卷列鎖。停止 timer 後 service 仍在執行；解鎖後正常完成，資料庫由 `revealed` 變成 `locked` 一次。 |
| 暫停期間有到期工作 | 第二題已到期。4.713 秒觀察涵蓋兩個測試週期，沒有新增批次摘要，該題維持 `locked`。 |
| 恢復定時觸發 | 重新建立暫時 timer，第一批將第二題推進到 `post_lock`，下一批的候選數與推進數皆為零。第一題維持 `locked`。 |
| 資料庫短暫離線 | 暫停這個測試庫接受新連線，service 回 exit 1，應用診斷為固定的 `lifecycle-scheduler: run failed`。恢復連線後，下一次自動執行成功且無重複變更。 |

**操作意義**　切換前要先停未來的排程，再確認已開始的批次完成。值班檢查要同時看最近成功完成的時間與失敗退出碼；整個 timer 停止時不會產生新的失敗訊息。正式週期、告警門檻、通知送達與實際 supervisor 行為仍待 staging 驗收。

原始收據與複驗程式位於 `I:/WinTemp/www-r4-timer-20261202/`（`timer-receipt.json`、`timer.py`）。最終確認正式 token 與計數列皆為零，本輪兩組 timer／service 與兩個容器均已移除。無產品、API 或 schema 變更。

## R4（2026-12-02）｜儲存隱私門檻、無票還原與登出返回

**正式票隱私阻塞。** R4 的防重 token 帶有帳號，分片計數帶有選項。兩者由同一個 PostgreSQL 交易寫入。資料庫的 `xmin` 記錄每個資料列版本的建立交易，更新亦會產生新版本。若計數列目前仍是該票建立的版本，資料庫層便可能連回選項。範圍包括保有該版本的實體備份。未解碼 WAL、未讀取歷史選票。發布解除條件見 [Roadmap](./www-project-launch-roadmap-2026-10-29.md)。[PostgreSQL 17 系統欄位](https://www.postgresql.org/docs/17/ddl-system-columns.html)

| 本機項目 | 驗證結果與界線 |
|---|---|
| 資料列版本 | 使用三張只有整數欄位的測試表。同一交易新增及更新所產生的兩個版本分別符合該交易識別；不同交易的對照列不符合。以 `pg_basebackup` 複製並獨立啟動 PostgreSQL 17.10 副本後，三項結果一致。來源庫及還原庫皆為 17 個遷移、零筆正式票 token、零筆選項計數列。 |
| 備份可恢復性 | 逐檔核對 R4 的 438 個成員。備份完成後在來源庫另寫一筆中性標記；副本只含備份前標記。開始啟動副本到 R4 readiness 200 為 2.02 秒，並在副本確認服務的連線。演練使用已在本機記憶體磁碟備妥的微型副本，未計遠端下載、代理切換或正式流量，正式 RPO／RTO 尚待目標環境測量。 |
| 代理暫停寫入 | 同一條 loopback HTTPS keep-alive 連線，暫停前 readiness 200，暫停中註冊回 503、readiness 仍回 200。恢復後無憑證註冊回到應用層的 401。本次使用本機測試代理。 |
| WebKit 返回投票頁 | Windows WebKit 27.2、390 × 844 觸控視窗，返回時重新載入文件，選擇已清除，版面未橫溢。真實快取還原斷言未通過（`pageshow.persisted=false`）。另測控制器在原生 `pagehide` 與人工觸發的 persisted `pageshow` 各自清空；實體 Safari 的 BFCache 仍待驗。[Playwright 導覽限制](https://github.com/microsoft/playwright/blob/main/docs/src/navigations.md#backforward-cache-bfcache) |
| 個人資料頁 | 原 R4 在 WebKit 登出後返回，個資 API 已拒絕存取，隱藏表單仍留有舊值。在獨立 R4 副本換入工作樹修正後，WebKit 驗證於個資頁直接登出及登出後返回，兩欄皆空。Chrome 158 驗證登入中返回可重新讀取資料，登出後返回時表單隱藏、兩欄皆空、API 回 401。最終 Chrome 這次登入中返回重新載入文件。 |

工作樹的 `GET /users/me` 與 `GET、PUT /users/me/profile` 回應加入 `Cache-Control: private, no-store`，頁面讀取登入狀態亦略過舊 HTTP 快取。登出或離開個資頁時清欄、隱藏表單，舊讀取與儲存結果不能重新填入；BFCache 還原時重新確認登入。無資料庫結構、授權規則或回應內容異動。這些修正尚未重新封裝。

本輪原始收據在 `I:/WinTemp/www-r4-storage-20261202/`，包括 `storage-receipt.json`、`webkit-receipt.json`（含實際 BFCache 未命中）、`webkit-independent.json` 與 `chrome-profile.json`。用來演練的 PostgreSQL 與還原副本均已移除。

驗證結果：一般測試 630 檔，3,171 通過、14 跳過。隔離 PostgreSQL 的註冊、個資與 Session 共 5 檔 10 項通過。typecheck、build、17 個遷移檔檢查及 `git diff --check` 通過。正式票相關 PG 套件與含票還原依上述停止條件暫停。未 commit、push 或部署。

## R4（2026-12-02）｜Linux 容器停止時的註冊寫入

重取下方 R4 封裝，核對封裝與 manifest 的 SHA-256，逐檔核對 438 個成員並安裝正式依賴。在 Docker 29.10.1 的隔離網路命名空間內，以 Node v24.23.0 的 `node dist/index.js` 直接作為 PID 1。PostgreSQL 17.10 使用新建的記憶體資料卷，套用 17 個遷移。服務僅監聽 loopback。演練使用合成帳號。

1. 在隔離庫以另一筆交易暫時鎖住 `users` 表，送出註冊，透過 `pg_locks` 與 `pg_blocking_pids` 確認寫入確實在等待該交易。
2. 執行 `docker stop -t 15` 送出 `SIGTERM`。使用全新 TCP 連線確認 listener 拒絕連入，再依案例釋放鎖。下列時間自發出停止命令起算，僅記錄本機觀測值。

| HTTP 排空設定 | 原請求與服務停止結果 | 重啟同一版本後 |
|---|---|---|
| 預設 10 秒，期限內解鎖 | 148 ms 時觀察到新連線被拒；原註冊收到 201，未發 Cookie；程序 exit 0 | readiness 200，重試註冊 409，帳號一筆，原憑證登入 201 並取得 Cookie |
| 測試值 2.5 秒，斷線後才解鎖 | 155 ms 時觀察到新連線被拒；2,590 ms 時客戶端已收到連線重設；解鎖後寫入完成，程序 exit 0 | readiness 200，重試註冊 409，帳號一筆，原憑證登入 201 並取得 Cookie |

本次只測直接進入 Linux 容器的註冊請求。HTTP 斷線後仍可能提交資料庫寫入。正式入口的代理摘流、排程停止、既有連線及在途正式票仍須在指定 staging 驗收。局部收據與複驗程式在 `I:/WinTemp/www-m3-drain-20261202/`（`receipt.json`、`drain.py`、`probe.mjs`）。演練結束後已確認本次容器均已移除。

## R4（2026-11-26）｜HTTPS、瀏覽器及跨版本回退驗收

分類 **LOCAL_ONLY**，發布 **RELEASE_NO_GO**。R4 從 `fix/prelaunch-hardening` 的未提交工作樹快照建置，基底為 `c08b80b532bcd372aa4f7827d74c2c746f3f8b69`。R3 以 `America/Los_Angeles` 啟動後，`POST /registration` 原有 JavaScript 日期參數被 PostgreSQL 驅動轉成前一天，觸發出生月份限制並回傳 500。R4 將該參數轉為 UTC 純日期字串，沿用既有註冊欄位、月份精度與帳號資格規則。

R4 對應的來源與驗收紀錄現已固定於本機提交。下表所列封裝來源仍指提交前的快照，候選包及 manifest 沿用當時的雜湊。見 [最新路線圖](./www-project-launch-roadmap-2026-10-29.md)。

| 項目 | 證據 |
|---|---|
| 路徑 | `I:/WinTemp/www-m3-local-candidate-r4-20261126/` |
| 候選包 | `www-m3-local-candidate-r4-20261126.tar.gz`，438 檔、319,860 bytes |
| 候選包 SHA-256 | `791002bdb9cb185e24b0b32117b3b8b20b151441dfcaa1c5242c3829589362d9` |
| `manifest.json` SHA-256 | `6c9b12682fce43e6239bfbf39faef97f64bc97b41b9a3dea80e91d4f04095560` |
| 來源指紋 | `d0210292f85b345249af6ce3c8b6203f586b4b4a36729465eb9762a5c22c88ab`，165 檔 |
| 相對 R3 | `dist/polls/repository.js`、其 source map 與本地標記共三檔不同。17 個遷移逐檔 SHA-256 相同。 |

1. **已靜態檢查／已測試**。雙時區 PostgreSQL 註冊測試修前 1 通過、1 失敗，修後 2 通過。全套 630 檔、3,168 項一般測試通過、14 跳過。27 檔、117 項 PostgreSQL 整合測試通過。乾淨快照 typecheck、build、封裝與逐檔安全解壓、生產依賴還原、遷移檔檢查及既有庫遷移重跑通過。此次獨立測試庫位於 loopback 55439 與 55440。
2. **HTTPS 瀏覽器流程**。由解壓 R4 的 `node dist/index.js` 經本機反向代理供 Chrome 存取，觀察到 TLS 1.3 及安全上下文。洛杉磯時區的受邀註冊回 201，資料庫月份正確，註冊後仍需明示登入。登入 Session 具 `Secure`、`HttpOnly`、`SameSite=Lax` 及 `Max-Age=43200`。不允許的 Origin 被拒。瀏覽器正式票 201，重複請求 409，只保留一筆 token 與合計一票。登出 204 後舊 Session 被拒。憑證與 TLS 私鑰均為本機合成資料，未加入封裝或系統信任存放區。
3. **治理與 F11 人工撤銷**。三個合成管理員完成停權錯字校正。提案人不能判定，第二位審查者在第一次決定後所見的待審內容一致，兩位獨立核准後才套用並產生一則公開通知。撤銷演練在同一交易停權並作廢兩個 Session，將該帳號的兩組 Bearer 設為已撤銷後換啟兩個服務實例。兩個實例皆拒絕舊 Cookie、舊 Bearer 和嘗試重新登入，對照帳號可正常存取。
4. **BFCache**。Chrome 的正式模式投票頁透過真實上一頁導航還原同一份文件，`pageshow.persisted=true` 且已選 radio 清除。參考答案控制器用合成選擇驗證真正的 `pagehide` 和持久化 `pageshow` 各自清除暫存。另檢查 390px 桌面視窗可容納投票頁。實體手機與 Safari 尚待驗。
5. **排程與切換**。封裝的正式入口驗證兩種到期狀態推進、批次上限、重跑零變更、並行只推進一次，以及異常時間欄位原地拒絕。同時啟動兩次時，其中一個 runner 可能回 `LOCKED_PERIOD_CONFLICT`／exit 2，實際只完成一次轉換。另測錯誤啟動設定下暫停寫入並恢復 R3，以及同一隔離資料庫的 R3 → R4 → R3。已寫入的兩筆 token 與兩張正式票均保留，R3 能讀取由 R4 建立的資料及 Session，重複投票仍回 409。Windows 使用測試程序切換與停止，未將結果當成正式 supervisor 排空驗收。R3 若在洛杉磯時區回切，仍有既知的新註冊缺口。
6. **收據與門禁**。原始收據在 `I:/WinTemp/www-m3-localqa-20261126/`，包含 `browser-receipt.json`、`bfcache-receipt.json`、`operations-receipt.json` 與 `cross-version-receipt.json`。修正一個註冊 DB 參數及其整合測試，另更新本文件、路線圖和邀請手冊。無新增資料表、遷移或 API。M4 仍需操作方提供隔離 DB、staging URL、TLS／代理、代管／備份配置、合成憑證及切換授權，再執行 Phase 316-B 的 staging 驗收。未 commit、push 或部署。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## R3（2026-11-26）｜解壓啟動與隔離還原通過

分類 **LOCAL_ONLY**，發布 **RELEASE_NO_GO**。封裝來源為 `fix/prelaunch-hardening` 工作樹，基底 `c08b80b532bcd372aa4f7827d74c2c746f3f8b69`，包含未提交的 F04、F07 和個人資料更新修正。以 Node `v24.22.3`／npm `12.2.3` 從獨立來源快照乾淨建置。

| 項目 | 證據 |
|---|---|
| 路徑 | `I:/WinTemp/www-m3-local-candidate-r3-20261126/` |
| 候選包 | `www-m3-local-candidate-r3-20261126.tar.gz`，438 檔、319,784 bytes |
| 候選包 SHA-256 | `06b7ac09cd152edd4d618b92d0a4d088b4adadc513e8a3bf5a42c32cb0c1f8b3` |
| `manifest.json` SHA-256 | `2321f50877c57eec043b0ef42f9a760ac436efe7e8b551b52bb4c76f0ab6a845` |
| 來源指紋 | `2808315f43ba1e8fb4c30b158c2be35d3365a5b0e2351a26d5db767cf2d2645c`，165 檔，見 `source-manifest.json` |
| 內容 | `dist/` 364 檔、`public/` 53 檔、`migrations/` 17 檔、npm 兩份清單、遷移入口及本地候選標記。封裝解壓後，以及執行後，再次完成逐檔雜湊比對。 |

1. **已靜態檢查／已測試**。`npm run typecheck`、`npm run build` 和 `git diff --check` 通過。工作樹一般測試 630 檔、3,168 項通過、14 跳過，獨立容器 PostgreSQL 整合測試 27 檔、116 項通過。解壓目錄使用 lockfile 還原 14 個生產依賴套件，直接依賴為 `pg@8.16.0`。遷移檢查、001–017 首次套用及重跑通過。
2. **解壓後啟動**。在解壓目錄從 `node dist/index.js` 以正式模式與合成憑證啟動，查到該程序只聽 loopback。13 項 HTTP 驗證通過，含個人資料寫入與讀回、陪審正常 201／停權 403、同一在任陪審員正式投票 201／重複 409、Reference Answer 404 及偽身分 401。核對一筆正式票 token 與合計一票、零參考答案 token、七席六張判定且開案保留、零公開終局事件。測試程序停止後驗證 listener 已關閉。命令與收據見外部目錄的 `runtime-smoke.mjs` 及 `runtime-receipt.json`。
3. **隔離備份與還原**。容器 `www-m3-r3-20261126-pg` 使用 `127.0.0.1:55438` 與卷 `www-m3-r3-20261126-pgdata`。全套 PG 測試使用 `www_test`，候選煙霧資料使用另建的 `www_candidate`。以 PostgreSQL 17 `pg_dump --format=custom` 備份，再用 `pg_restore --exit-on-error --single-transaction` 還原到新庫 `www_candidate_restore`。還原後的 17 個遷移版本、正式票 token／總票數、席次／判定、開案狀態與原庫相符。還原庫的 readiness 和合成帳號個人資料 API 均回 200。計時與核對見 `backup-timing.json`、`restore-smoke.mjs` 及 `restore-receipt.json`。單機合成資料計時僅供本次驗證。
4. **驗證修正**。第一次煙霧測試使用全套測試後的資料庫，殘留測試帳號取得一席，令預設陪審員名單不符。改用新庫後通過。還原核對最初把檔名副檔名算入遷移版本，修正測試比對後通過。歷史 R2 收據保留，本機未找到 R2 實體封裝可供相容性驗證。
5. **變更邊界**。本輪專案內只更新本收據及路線圖，沒有產品程式、資料表、遷移或 API 變更。候選包、依賴與測試收據均在獨立目錄，合成備份留在隔離容器。真機 BFCache、正式 HTTPS／代理、跨環境備份與部署回退仍待驗。未 commit、push 或部署。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## R1 與 R2 歷史收據

票號：`WWW-M3-LOCAL-CANDIDATE-R1-20261102`。日期：2026-11-02。

分類：**LOCAL_ONLY**。發布：**RELEASE_NO_GO**。

這是 dirty work tree 加上一次本地 `npm run build` 的候選 archive，不是固定 commit，也不是 release。作者是 Cursor Grok 4.7（w8:p4）。我不是獨立驗收者。D1–D4 仍未核准。正式 HTTPS、認證、反向代理、備份恢復、真機門禁都還沒過。沒有部署授權。

## 身份

| 項目 | 值 |
|---|---|
| HEAD | `c08b80b532bcd372aa4f7827d74c2c746f3f8b69` |
| branch | `fix/prelaunch-hardening` |
| 身份種類 | `HEAD+dirty` |
| 封裝當下 porcelain | 124 列：56 個已追蹤修改（` M`）、68 個未追蹤（`??`） |
| porcelain SHA256 | `7ebfafce06c71a6dff35f117f70aaa69dff7ab2f9fa58474f44dc539cd55f720` |

完整檔名在 `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\logs\git-status-before.txt`。這份收據和 `docs/launch-grok-handoff.md` 的本票段是 archive 凍結之後才寫的，不在來源指紋裡，也不在 archive 裡。寫完之後 porcelain 會多出本檔；那不改變 archive。

## 來源指紋與 archive

兩者分開。來源指紋不含 `dist`、不含 TEMP、不含這份收據、不含 manifest。

| 項目 | 值 |
|---|---|
| 來源指紋 SHA256 | `1c8125127217e8eb4bdeb8b9f7caa30169eb1c74feccc3e0d8bfb99b05b51ef8` |
| 來源輸入檔數 | 164（`src` 91、`public` 53、`migrations` 17、`package.json`、`package-lock.json`、`scripts/migrate.mjs`） |
| archive | `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\www-m3-local-candidate-r1-20261102.tar.gz` |
| archive SHA256 | `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` |
| archive 位元組 | 312970 |
| archive 成員 | 438 |
| manifest | `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\manifest.json` |
| manifest SHA256 | `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` |

manifest SHA256 寫在 `producer\logs\manifest.sha256`，沒有回寫進 manifest。逐檔 SHA256 只在 manifest 的 `source_inputs.files` 與 `archive.files`。

archive 成員：`dist` 364、`public` 53、`migrations` 17、`package.json`、`package-lock.json`、`scripts/migrate.mjs`、`LOCAL_ONLY_RELEASE_NO_GO.txt`。`package.json` 入包 SHA256 與工作樹原文相同。

## 實際路徑

- `npm start` 是 `node dist/index.js`。
- `npm run scheduler:lifecycle` 是 `node dist/lifecycle-scheduler.js`，檔在 `dist` 裡。本票沒有執行它。
- `npm run migrate` 是 `node scripts/migrate.mjs`。該檔只 import `node:` 與動態 `pg`，並讀 `../migrations` 的 `.sql`。沒有其他本地 script。
- 靜態檔從 `dist/http/server.js` 的 `../../public/` 讀取。`sendPublicFile` 的路徑與頁面裡的 `.html` / `.js` / `.css` 參照都在 `public/`。沒有缺檔。
- `src` 全是 `.ts`。`tsconfig.json` 會為每個檔寫出 `.js`、`.js.map`、`.d.ts`、`.d.ts.map`。91 × 4 = 364，沒有多餘的舊 `dist` 檔。`.js.map` 沒有 `sourcesContent`。
- 直接依賴只有 `pg`，鎖檔有 `node_modules/pg`。`node_modules` 沒有打進 archive。

刻意不入包：`.env`、憑證、本機設定、`.git`、`node_modules`、`tests`、其他 `scripts`、log、文件、這份收據、manifest、producer log。沒有讀或印出秘密。`package.json` 仍列著 test、smoke、demo script 名稱，那些檔不在 archive 裡，不能拿這個包去跑。

## 建置與受測來源

工作目錄 `I:\Projects\WWW project`。`npm run build` 只跑一次，exit 0。log：`producer\logs\build.log`。

建置前後，`src`、`tests`、`public`、`migrations`、`scripts`、`package.json`、`package-lock.json`、`tsconfig.json` 的位元組指紋相同。git porcelain 也相同。`dist` 是 gitignore，不在 porcelain 裡。

第一次打包在寫 archive 之前，把頁面上的 `/faq` 這類路由連結誤當成缺檔而停下。那不是缺檔。恢復時重算來源指紋，與建置前後的紀錄相同，所以沒有第二輪 build。

| 命令 | exit |
|---|---|
| `git rev-parse HEAD` | 0 |
| `git rev-parse --abbrev-ref HEAD` | 0 |
| `git status --porcelain=v1 --untracked-files=all` | 0 |
| `npm run build` | 0 |
| `tar -czf` | 0 |
| `tar -tzf` | 0 |

工具：Node `v24.22.1`，npm `12.1.0`。`package.json` 的 `engines.node` 仍是 `>=20`，沒有改。2026-11-02 查 [Node.js Releases](https://nodejs.org/en/about/previous-releases)：v24 是 LTS；同頁 v20 已 EOL。下載頁當時列出的 v24 套件是 v24.22.2。這台機器是同一條 LTS 上的 v24.22.1，沒有升版，也沒有改全域 Node。`>=20` 仍會接受已 EOL 的 v20；這是既有欄位，不是本票放寬。

## 沒有做的事

作者沒有 `npm ci`、沒有 `npm start`、沒有連線 PostgreSQL、沒有 `migrate` apply、沒有 integration、smoke、Docker、正式平台或憑證。全庫 `npm test` 沒有重跑。先前普通測試 629 files / 3134 pass / 14 skip 是上一張票的結果，不是這張票新跑的。

## 總監接受（封裝、安裝、靜態解析）

總監核對 `I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\reviewer-report.json`，並親算 archive 與 manifest 的 SHA256，與上表完全相同。判定是有界 **PASS_VERIFIED**。分類維持 **LOCAL_ONLY**，發布維持 **RELEASE_NO_GO**。Scoped 仍是 **8/12**。

AGY 在 `I:\WinTemp\www-m3-local-candidate-r1-20261102\reviewer\extract` 執行 `npm ci --omit=dev --ignore-scripts`，exit 0，還原生產依賴 `pg`（added 14 packages）。作者沒有實跑這次安裝。archive 與 manifest 保持凍結，沒有重打包。

這次接受只覆蓋封裝、依賴還原與靜態入口解析。它不包含行程啟動、正式認證或發布。D1–D4 仍未核准。HTTPS、反向代理、備份恢復與真機仍未過。

## AGENTS.md §20

1. 修改檔案：本檔、`docs/launch-grok-handoff.md`。gitignore 的 `dist/` 由唯一一次 `npm run build` 重寫。產品原始碼、`public`、`tests`、`migrations`、`package.json`、`package-lock.json`、設定與部署腳本都沒有改。封裝腳本只在 `I:\WinTemp\www-m3-local-candidate-r1-20261102\producer\pack.mjs`。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：archive 不含 `.env`、憑證、log、測試 fixture 或使用者資料。沒有建立 user–option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：只做檔案封裝與 `npm run build` exit 0。沒有全庫、typecheck、migration apply、安裝或啟動。
7. 剩餘限制：LOCAL_ONLY / RELEASE_NO_GO。HEAD+dirty，不能當成 `c08b80b` 的乾淨發布。D1–D4 未核准。HTTPS、認證、代理、備份恢復、真機未過。作者沒有安裝依賴；AGY 事後在 reviewer extract 安裝，見上方接受段。服務與資料庫未啟動。
8. 沒有 commit，沒有 push，沒有 deploy。

## WWW-M3-RUNTIME-PREFLIGHT-R1-20261102

作者：Cursor Grok 4.7（w8:p4）。這一段只準備下一張動態驗收的輸入。沒有 listen，沒有連線 PostgreSQL，沒有套用 patch，沒有重打包。方案與 patch 在 `I:\WinTemp\www-m3-runtime-preflight-r1-20261102\producer`。

總監接受本段為有界前置／靜態收據，不是動態 PASS。表內 deadDB 預期沒有實跑。實作見下一節 `WWW-M3-BIND-HOST-R1-20261102`。

### 真入口與 bind 缺口

`node dist/index.js` 呼叫 `createApp().startHttpServer(port)`。port 來自 `PORT`，預設 3000。`src/app.ts` 與凍結 archive 的 `dist/app.js` 都是 `server.listen(port)`，兩處都沒有 host。`createAppWithPollService` 也是同一種呼叫；它不是這次要證明的入口。

Node.js 24 的 [net.Server.listen](https://nodejs.org/docs/latest-v24.x/api/net.html#serverlistenport-host-backlog-callback) 規定：省略 host 時，有 IPv6 就聽未指定位址 `::`，否則聽 `0.0.0.0`；多數系統上 `::` 也會一併聽 `0.0.0.0`。程式裡沒有第二個環境鍵可以把這個呼叫改成 127.0.0.1。防火牆、全域設定與系統安裝不算這個保證。因此現有候選沒有不改程式就能只聽 127.0.0.1 的方式。

`git apply --check` 對 `producer\bind-host.patch` 是 exit 0。白名單只有 `src/app.ts`。`WWW_BIND_HOST` 空白或不存在時仍是 `server.listen(port)`；有值才是 `server.listen(port, host)`。本前置當下沒有 apply。下一票把同一 helper 寫進工作樹；凍結 archive 的 `dist/app.js` 仍是兩處 `server.listen(port)`。

風險：變數若進入長期環境就會改變 bind。無效 host 沿用現在的 listen error，不加新的錯誤處理。日誌只印 port。之後要用該 PID 的 `netstat` 確認只有 `127.0.0.1`。打到 127.0.0.1 的 HTTP 200 不能單獨證明 socket 沒有聽全介面。

### 下一張動態驗收的命令

執行檔是 `producer\runtime-preflight-plan.mjs`。本票兩次結果：

| 命令 | exit |
|---|---|
| `node runtime-preflight-plan.mjs` | 0，沒有啟動 |
| `node runtime-preflight-plan.mjs --execute --cwd "I:\Projects\WWW project"` | 3，當時的 `dist/app.js` 沒有 loopback 條件，拒絕於 listen 之前。本票 build 之後不要再跑這條 |

工作目錄必須是含 `dist/index.js` 與 `node_modules/pg` 的目錄。凍結 extract 還沒有這個 patch，所以現在不能對它 `--execute`。子程序使用新的環境物件，只繼承 Windows 的 `SYSTEMROOT`。不讀、不複製現有 `DATABASE_URL`、`APP_ENV` 或憑證。

| 鍵 | 非秘密占位 |
|---|---|
| `APP_ENV` | `production` |
| `PORT` | `38765` |
| `WWW_BIND_HOST` | `127.0.0.1` |
| `DATABASE_URL` | `postgres://preflight:preflight@127.0.0.1:55432/www_preflight_absent` |
| `ADMIN_AUTH_CREDENTIALS_JSON` | 64 個 0 的 `token_sha256`，`admin_user_id` `00000000-0000-4000-8000-000000000000`，role `admin`，兩個 correction 權限。沒有對應的 Bearer 明文 |
| `WWW_PG_CONNECTION_TIMEOUT_MS` | `5000` |
| `WWW_PG_READY_TIMEOUT_MS` | `2000` |

明確不設：`USER_AUTH_CREDENTIALS_JSON`、`CREATOR_SESSION_ALLOWED_ORIGINS_JSON`、`CREATOR_SESSION_ALLOW_INSECURE_COOKIE`、`CREATOR_SESSION_LOCAL_TEST_ISSUER_ENABLED`、`LOGIN_SESSION_ALLOWED_ORIGINS_JSON`、`TRUSTED_PROXY_IPS`。production 下 creator origin 若設成 `http://127.0.0.1` 會在 listen 前丟出例外，所以留空。

`APP_ENV=production` 時，`createUserAuthResolverFromEnv` 不讀 `X-User-Id`。`development` 與 `test` 才會打開那個 header。參考答案在 production 於 `src/http/poll-routes.ts` 直接回 404，不會進入提交。

死資料庫、且 socket 已確認只有 127.0.0.1 時，負控制不需要真帳號或真票：

| 請求 | 預期 |
|---|---|
| `GET /health` | 200，`status=ok`，`milestone=phase-0-5b`。沒有 `/health/live` |
| `GET /health/ready` | 503，`status=unavailable`。查詢失敗不回 SQL 或連線字串 |
| `GET /users/me`，有無 `X-User-Id` | 都是 401 `AUTH_REQUIRED` |
| `GET /creator/session` 加 `X-User-Id` | 401 `AUTH_REQUIRED` |
| `GET /admin/correction-audit`，Bearer `preflight-not-a-token` | 401 `ADMIN_AUTH_INVALID` |

`POST` 參考答案、正式投票與 vote-by-index 會先經過 PostgreSQL 額度計數。資料庫不存在時外層變成 500。這個 500 不能拿來證明參考答案關閉或認證拒絕。ready 的 200 也要等新的隔離庫完成既有 migration。那一步才能對 `POST /polls/00000000-0000-4000-8000-000000000001/reference-answer` 期待 404，並對未帶認證的 vote 與 vote-by-index 期待 401。請求不帶 `option_id` 或 `option_index`。

隔離：`DATABASE_URL` 只用 `127.0.0.1:55432`。禁止 5432、5433 與既有卷。只記錄並結束自己的 PID：先 `SIGINT`，八秒後才結束該 PID。不建立容器，不清理別人的程序或卷。

D1–D4 仍未核准。這份前置沒有把 HTTPS、代理、備份恢復或真機算成已過。

### AGENTS.md §20

1. 修改檔案：本段與 `docs/launch-grok-handoff.md`。TEMP 新增 `preflight-plan.md`、`bind-host.patch`、`runtime-preflight-plan.mjs`。`src`、`public`、`tests`、`migrations`、package、lock 與設定沒有改。archive 與 manifest 沒有重寫。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。patch 尚未進程式。
4. 隱私與完整性：占位憑證沒有 Bearer 明文，沒有讀取現有秘密，沒有 user–option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：方案腳本 exit 0；對目前 dist 的 `--execute` exit 3，發生在 listen 之前。`git apply --check` exit 0。沒有 build、typecheck、全庫、integration、smoke、安裝或啟動。
7. 剩餘限制：loopback 動態證明要等總監放行 `src/app.ts` 並產生新的 dist。死資料庫不能覆蓋參考答案與投票的 HTTP 結果。D1–D4 未核准。正式門禁未過。
8. 沒有 commit，沒有 push，沒有 deploy。

## WWW-M3-BIND-HOST-R1-20261102

作者：Cursor Grok 4.7（w8:p4）。我不是真入口執行者。產品只改 `src/app.ts`：兩個 factory 的 `server.listen(port)` 改呼叫未匯出的 `listenOnRequestedHost`。`WWW_BIND_HOST` trim 後為空或未設時仍是 `server.listen(port)`；非空才是 `server.listen(port, host)`。沒有把預設改成 loopback，沒有第二個 HOST 變數，沒有改 `src/index.ts`。無效 host 仍走既有 listen error。

這是工作樹的新 build，不是凍結 archive 的動態 PASS。archive SHA256 仍是 `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6`，manifest SHA256 仍是 `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421`。

| 檔 | SHA256 |
|---|---|
| `src/app.ts` | `3672b3c04b347beb5bad54cc3fbc970004b89f232de592f1a1adfbeec7268637` |
| 本票 build 的 `dist/app.js` | `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2` |
| 本票 build 的 `dist/index.js` | `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10` |

未改產品時，`tests/http/app-bind-host.test.ts` exit 1：六個 spy 通過；兩個 factory 在 `WWW_BIND_HOST=127.0.0.1` 時 `server.address()` 是 `::`，不是 `127.0.0.1`。套上 helper 後同一檔與 `health-ready`、`http-shutdown` 共 15 項通過，exit 0。空白、未設與純空白的 spy 只證明 `listen` 被呼叫一次且參數是 `[port]`。那是單元分支，不是 `node dist/index.js` 驗收。設成 `127.0.0.1` 的兩項有真正 `listen`，並讀 `server.address()`。那仍是 vitest 裡的 factory，不是 dist 入口。

局部環境用 `vi.stubEnv`，`afterEach` 用 `vi.unstubAllEnvs()`。`WWW_BIND_HOST` 傳 `undefined` 會刪除該變數。沒有新依賴。

作者沒有執行 `node dist/index.js`，也沒有連 PostgreSQL。總監核對 `src/app.ts` diff、新測試與 `I:\WinTemp\www-m3-bind-host-r1-20261102\reviewer\runtime-receipt.json`，並親算上表三個 hash 一致，接受本票有界 **PASS_VERIFIED**，票閉合。作者收到 AGY 的六項動態結果，六項 `pass` 都是 true；作者沒有自己執行：

| 請求 | 結果 |
|---|---|
| `GET /health` | 200，`status=ok`，`milestone=phase-0-5b` |
| `GET /health/ready` | 503，`status=unavailable` |
| `GET /users/me` | 401 `AUTH_REQUIRED` |
| `GET /users/me` 加偽 `X-User-Id` | 401 `AUTH_REQUIRED` |
| `GET /creator/session` 加偽 `X-User-Id` | 401 `AUTH_REQUIRED` |
| `GET /admin/correction-audit`，Bearer `preflight-not-a-token` | 401 `ADMIN_AUTH_INVALID` |

AGY 的子程序 PID `49332` 只聽 `127.0.0.1:38765`。停止方式是 `SIGINT`，`exitCode` 是 null，`pidGone` 與 `portGone` 都是 true，`ownPidStillListening` 是 false，`gracefulDrainClaimed` 是 false。PID 退出與 port 消失已記錄；graceful hook 與 pool 排空沒有被當成已驗。這是新 build 的動態證據，不是凍結 archive 的動態 PASS。

D1–D4 未核准。Scoped 仍是 8/12。分類 LOCAL_ONLY，發布 RELEASE_NO_GO。

### AGENTS.md §20

1. 修改檔案：`src/app.ts`、`tests/http/app-bind-host.test.ts`、本段、`docs/launch-grok-handoff.md`。TEMP 新增 `dead-db-runtime.mjs` 與 logs。沒有改 index、http server、auth、DB、SQL、ready、其他測試、config、package、migrations。archive 與 manifest 沒有重寫。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。listen 的 host 只在 `WWW_BIND_HOST` 非空時改變。
4. 隱私與完整性：沒有 user–option 聯結，沒有讀取現有秘密，admin 占位沒有 Bearer 明文，空權限。參考答案與投票沒有在本票送出。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：RED exit 1；GREEN 與 health-ready、http-shutdown 共 15 項 exit 0；`npm run typecheck` exit 0；`npm run build` exit 0；腳本 `node --check` exit 0。沒有全庫 629，沒有 PG，沒有啟動 dist 入口。
7. 剩餘限制：六項真入口結果已由 AGY 實跑，作者沒有執行，總監已接受。graceful 未驗。spy 不是入口驗收。凍結 archive 沒有動態通過。無效 host 的 listen error 沒有另測。D1–D4 未核准。正式門禁未過。
8. 沒有 commit，沒有 push，沒有 deploy。

## WWW-M3-LIVE-DB-RUNTIME-R1-20261102

作者：Cursor Grok 4.7（w8:p4）。本票不改產品、測試、config、package、migrations，不重跑 typecheck 或 build，不重打包。上票 source／build hash 在本票準備時再算一次，仍然一致：

| 檔 | SHA256 |
|---|---|
| `src/app.ts` | `3672b3c04b347beb5bad54cc3fbc970004b89f232de592f1a1adfbeec7268637` |
| `dist/app.js` | `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2` |
| `dist/index.js` | `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10` |

凍結 archive `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` 與 manifest `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` 也再算一次，沒有變。上票 typecheck 與 build 都是 exit 0，本票引用該結果，沒有重跑。

作者沒有啟動第二個 server，沒有執行 Docker，沒有連 PostgreSQL。可執行檔在 `I:\WinTemp\www-m3-live-db-runtime-r1-20261102\producer`：`compose.yml`、`live-db-runtime.mjs`、`npm-test.mjs`。兩個腳本都只做 `node --check`，exit 0。

`live-db-runtime.mjs` 先核對上表 hash。55432 已在聽，或本地沒有 `postgres:17-alpine`，或同名容器／卷已存在，就 exit 3，不 pull、不重試、不刪既有對象。通過後才 `docker compose -p www-m3-live-r1-20261102 up -d --wait`。發布位址是 `127.0.0.1:55432:5432`，資料庫 `www_test`，帳密沿用 repo `docker-compose.test.yml` 的測試占位 `postgres`／`postgres`，只放進子程序環境。inspect 必須看到 healthy、HostIp `127.0.0.1`、HostPort `55432`、映像 `postgres:17-alpine`，而且新卷 Id 不在啟動前的卷清單，也不等於 `6953ec8a…` 或 `cfe3ab03…`。失敗時容器與卷留著。

接著只對該庫跑既有 `scripts/migrate.mjs`。`schema_migrations` 必須等於 `migrations/*.sql` 的 17 個檔名。然後從 repo 的 `dist/index.js` 啟動，`APP_ENV=production`、`WWW_BIND_HOST=127.0.0.1`、空權限 admin JSON，不設用戶憑證。該 PID 的 socket 必須全是 `127.0.0.1`，否則 exit 4，不把 HTTP 當成功。

HTTP 斷言是固定 body，請求不帶 `option_id` 或 `option_index`：

| 請求 | 預期 |
|---|---|
| `GET /health` | 200 `{status:ok, milestone:phase-0-5b}` |
| `GET /health/ready` | 200 `{status:ready}` |
| `GET /users/me`，有無偽 `X-User-Id` | 都是 401 `AUTH_REQUIRED` |
| `POST /polls/00000000-0000-4000-8000-000000000001/reference-answer`，body `{}` | 404 `NOT_FOUND` |
| `POST .../vote` 與 `.../vote-by-index`，body `{}`，有無偽 `X-User-Id` | 都是 401 `AUTH_REQUIRED` |

之後只查列計數。`poll_vote_tokens`、`poll_option_vote_counters`、其 `vote_count` 合計、`poll_reference_answer_tokens`、`users`、`polls`、`abuse_audit_events` 必須是 0。`http_rate_limit_counters` 只允許 `poll_write` 且 `request_count` 合計 5；這是五個 POST 的額度寫入，不是故障，查詢不選 `option_id` 或 user–option 列。狀態或 body 不同就 exit 5，並保存原始 HTTP 與 SQL。本票不改產品、不放寬斷言。

腳本保存 compose／migrate exit、容器埠與卷 Id、schema 版本、HTTP status／body、副作用列、PID 停止方式。只停自己的 node PID。`gracefulDrainClaimed` 固定 false。新容器與新卷不刪。不碰 5432、5433 與既有卷。exit 0 才表示 HTTP、副作用與 PID／port 收尾都過。這不是正式 auth、HTTPS、代理、備份、真機或部署通過。

`npm-test.mjs` 另跑一次 `vitest run`。子程序刪除 `DATABASE_URL`、`ADMIN_AUTH_CREDENTIALS_JSON`、`USER_AUTH_CREDENTIALS_JSON`、`PGPASSWORD`。沿用 `vitest.config.ts`，其中已排除 `tests/integration/**`。總數與 skip 照實記錄，不硬鎖 629，不改 skip 或斷言。不做其他 integration、smoke、壓力或備份測試。

作者沒有自己執行這兩個腳本。已核對 AGY 收據，兩次都是 exit 0：

| 來源 | 結果 |
|---|---|
| `reviewer\live-runtime-receipt.json` | compose exit 0，容器 `www-m3-live-r1-20261102-postgres-1` healthy，`127.0.0.1:55432`，映像 `postgres:17-alpine`。卷名 `www-m3-live-r1-20261102_www-m3-live-r1-20261102-pgdata`，識別用 Name，不在啟動前的 6 個卷裡。migrate exit 0，`schema_migrations` 為 001–017。PID `25200` 只聽 `127.0.0.1:38765`。9 項 HTTP 都 `pass`。vote token、counter、reference token、users、polls、abuse 都是 0；`rate:poll_write` 是 5。`SIGINT` 後 `pidGone` 與 `portGone` 為 true，`exitCode` 為 null，`gracefulDrainClaimed` 為 false。容器與卷保留。`archiveDynamicallyPassed` 與 `formalGatesClaimed` 都是 false |
| `reviewer\npm-test-receipt.json` | exit 0。子程序已去掉 `DATABASE_URL` 與三個憑證鍵。日誌正文是 Test Files 630 passed (630)、Tests 3142 passed｜14 skipped (3156)。3156 是總數，14 skip 沒有執行。尾端 JSON 的 `summary` 是空陣列，因為 vitest 彩色控制碼讓腳本的純文字篩選沒配上；計數以同一檔的日誌正文為準。沒有硬鎖 629 |

總監核對 live-runtime 原始 JSON、17 個 migration 清單與普通測試 raw，並 inspect 確認容器仍 running、`127.0.0.1:55432`、新卷仍在。判定有界 **PASS_VERIFIED**，票閉合。作者沒有自己執行。graceful 未驗。這不是凍結 R1 archive 的動態 PASS。

D1–D4 未核准。Scoped 仍是 8/12。分類 LOCAL_ONLY，發布 RELEASE_NO_GO。

### AGENTS.md §20

1. 修改檔案：本段與 `docs/launch-grok-handoff.md`。TEMP 新增 `compose.yml`、`live-db-runtime.mjs`、`npm-test.mjs`。產品、tests、config、package、migrations 沒有改。沒有重 build、typecheck 或重打包。archive 與 manifest 沒有重寫。
2. 新增或修改資料表：作者無。腳本準備讓 AGY 對新空庫套既有 001–017，作者沒有執行。
3. 新增或修改 API：無。
4. 隱私與完整性：HTTP 不送 `option_id` 或 index，不建帳號、不登入、不寫正式票或 Reference Answer。副作用查詢只取計數。占位密碼是既有測試 compose 的 `postgres`，沒有讀取真憑證。沒有 user–option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：作者只重算 hash，並對兩個腳本做 `node --check` exit 0。作者沒有 Docker、server、PG 或 `npm test`。AGY 實跑 `live-db-runtime.mjs` 與 `npm-test.mjs` 都是 exit 0；作者已核對上述兩份 reviewer 收據。上票 typecheck／build exit 0 只被引用。
7. 剩餘限制：總監已接受有界 PASS_VERIFIED。630 files、3142 pass、14 skip；不是 3156 項都執行。graceful 未驗。凍結 R1 archive 沒有動態通過。本機 production 不是正式門禁。新容器與新卷仍留著。D1–D4 未核准。
8. 沒有 commit，沒有 push，沒有 deploy。

## WWW-M3-LOCAL-CANDIDATE-R2-20261102

作者：Cursor Grok 4.7（w8:p4）。這是對齊 live 票已驗證 build 的新 archive，不是 R1 的覆寫。R1 archive `5bfe28bbde47b9ac24d64e3eb2c9a5c193a4d169889d19531b0d12968de769a6` 與 manifest `256c92fc563072fa9abb541a9facce5611da6967a0e26a1daf02408df6a82421` 封裝後再核對仍相同。沒有重 build、typecheck 或 `npm test`。沒有改 src、public、tests、migrations、package、lock、config。沒有啟動 server，沒有碰 PostgreSQL。

封裝前三個 hash 與 live 票一致：`src/app.ts` `3672b3c04b347beb5bad54cc3fbc970004b89f232de592f1a1adfbeec7268637`，`dist/app.js` `08f5a10d64ab3a750f8a0c0b6b1c2cdb1659a74d4ec0e82e30ad21b19dec2db2`，`dist/index.js` `b73fa43d7dff87bd80448d75f15e286367b5991be56c8e4e517ed4fae8547b10`。其餘 source input 與 R1 manifest 逐檔相同，只有 `src/app.ts` 不同。dist 相對 R1 只有 bind-host 產物不同；其他 dist 成員相同，所以沒有把整包說成全部不同。

| 項目 | 值 |
|---|---|
| archive | `I:\WinTemp\www-m3-local-candidate-r2-20261102\producer\www-m3-local-candidate-r2-20261102.tar.gz` |
| archive SHA256 | `3579b46d342b09df5c58d981252c8da393b026a1e9f0cdbe740fee8675de43c9` |
| archive bytes | 313165 |
| 成員 | 438 |
| manifest SHA256 | `8b73aff618f77d6b8c2b99d7f351eb0be0524d71ee521bd0624a6a6636b91fc0` |
| source fingerprint | `aabdade309e6fdffec9ee59045e9a716b2f46f821fa670bd9e53fa8ae2ed081b` |
| live receipt SHA256 | `023ca637cd4e10a72f444303f6bc191f4951d788b9a27a14747a3f2065bfeb48` |
| 身份 | HEAD+dirty，`c08b80b532bcd372aa4f7827d74c2c746f3f8b69`，porcelain 126。不是乾淨 commit |

R1 與 R2 成員逐檔比對：435 個相同。不同的只有 `dist/app.js`、`dist/app.js.map`，以及 `LOCAL_ONLY_RELEASE_NO_GO.txt`。前兩個是 bind-host 的 emit；`dist/app.d.ts`、`dist/index.js` 與 R1 相同。標記檔只宣告 LOCAL_ONLY / RELEASE_NO_GO，不是執行紀錄。

啟動時要明確設 `WWW_BIND_HOST=127.0.0.1` 才綁 loopback。未設或 trim 後空白仍是 `server.listen(port)`。這不是部署授權。

作者沒有從 R2 解壓目錄啟動。AGY 在 `I:\WinTemp\www-m3-local-candidate-r2-20261102\reviewer\extract` 解壓，438 檔對上 manifest，並在該目錄執行 `npm ci --omit=dev --ignore-scripts --prefer-offline`，exit 0。作者沒有自己執行。已核對 `reviewer\r2-runtime-receipt.json`，exit 0：`archiveDynamicallyPassed` 為 true。PID `69168` 只聽 `127.0.0.1:38765`。9 項 HTTP 都通過。業務表維持 0。`rateLimit.rolledWindow` 為 true，stored count 由 5 到 5，是 60 秒窗過期後的重設。`SIGINT` 後 `pidGone` 與 `portGone` 為 true，`exitCode` 為 null，`ownPidStillListening` 為 false，`gracefulDrainClaimed` 為 false。容器與卷沒有重建。

`npm-test-receipt.json` 保持原樣，SHA256 `73ef0e71d5b5b0e7b5cbf9b92187beec15ec29a4976409619541acff2506219c`，94485 bytes。`npm-test-summary.clean.json` 是可被解析的 plain JSON：630 files passed、3142 passed、14 skipped、總數 3156。14 skip 沒有執行。這份摘要沒有重跑測試。

這是 R2 解壓目錄的本地動態通過。它不是正式 auth、HTTPS、代理、備份、真機或部署授權。總監回報由 AGY 送出。

D1–D4 未核准。Scoped 仍是 8/12。分類 LOCAL_ONLY，發布 RELEASE_NO_GO。

### AGENTS.md §20

1. 修改檔案：本段與 `docs/launch-grok-handoff.md`。TEMP 新增 `pack.mjs`、`r2-extract-runtime.mjs`、archive、manifest、logs。產品、tests、config、package、migrations、public 沒有改。R1 archive 與 manifest 沒有重寫。
2. 新增或修改資料表：無。
3. 新增或修改 API：無。
4. 隱私與完整性：archive 沒有 `.env`、憑證、`.git`、`node_modules`、tests 或 log。沒有 user–option 聯結。
5. 日誌／metrics／APM／錯誤 payload 自查：

```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

6. 測試或驗證：作者的 `pack.mjs` exit 0，`r2-extract-runtime.mjs` 只做 `node --check`。作者沒有 build、typecheck、`npm test`、Docker、server 或 PG。AGY 的解壓、`npm ci` 與 extract runtime 都是 exit 0；作者已核對 `r2-runtime-receipt.json` 與 `npm-test-summary.clean.json`。
7. 剩餘限制：R2 解壓目錄的 9 項 HTTP 已由 AGY 實跑，作者沒有執行。graceful 未驗。這不是正式 auth、HTTPS、代理、備份、真機或部署。D1–D4 未核准。
8. 沒有 commit，沒有 push，沒有 deploy。
