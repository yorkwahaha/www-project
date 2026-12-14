# WWW Project 接手交接（Takeover Handoff）

建立：2026-12-14。接手者持續更新本檔；每完成一批工作就更新「進度紀錄」與「驗證」兩節。

> **現行權威狀態請先讀 [`docs/handover-v1.md`](./handover-v1.md)**（2026-12-15 版：完成範圍、阻塞門檻、操作入口、環境變數與下一步）。本檔保留為依日期累積的批次流水帳。

## 目前狀態（接手時）

- 分支 `fix/prelaunch-hardening`，HEAD `9a9d1e0`；工作樹髒（R5 無票封裝增量未提交）。
- 發布狀態仍為 `LOCAL_ONLY / RELEASE_NO_GO`，`src/app.ts` 固定 `submissionsPaused: true`。
- 接手時實跑：`npm test` 631 檔 3,172 通過 / 14 跳過；typecheck、migrate:check 綠。

## 本批工作範圍（接手者決策）

依盤點報告五刀中「可安全獨立完成」的部分：

1. 整理工作樹：分包提交既有 R5 增量（不 push）。
2. 清理 14 個長期 skipped 的前端測試（逐個判斷：修活或刪除過期 guard）。
3. F05：新增唯讀 split-row 稽核腳本（不自動修復，依 D2 政策）。
4. 保存期限：新增 dry-run 預設的過期資料清理腳本（僅限已不可用/已過期列）。
5. 部署骨架：Dockerfile、.dockerignore、本機 prod-like compose、CI workflow（僅檔案，不觸碰任何真實環境）。
6. Spread Score：統一 suspended-correction 的 stub 路徑（先追蹤實際資料流再動）。

## 明確不做（需使用者裁定，見盤點報告）

- 正式票儲存重設計與顯示門檻調整（AGENTS §16 stop condition，需授權＋獨立審查）。
- 生產身分系統選型（密碼/OIDC、Email、復原流程）— 需產品決策。
- Follow/通知管道、搜尋、管理後台 UI 的完整實作 — 列入下一批候選（本批已完成最小 Admin 唯讀稽核頁 `/admin`；校正決策寫入 UI 仍待辦）。

## 第二批工作範圍（2026-12-14 續）

1. Admin 校正決策寫入 UI：`/admin` 頁加 review-context 檢視、獨立提交決定（approve/reject＋reason_code)、quorum 後套用。盲審由 API 強制，UI 不呈現他人決定。
2. Feed 搜尋：`GET /polls/feed?q=` 標題/描述關鍵字（方向中立、搜尋字不入任何 log），explore 頁加搜尋輸入。
3. 補驗上一批 PG 項目：嘗試啟動 Docker，實跑 F05 稽核/過期清理與 PG integration（環境不可用則如實註記）。

仍不做：正式票重設計、生產身分選型、follow 通知（無管道決策）、RA production 開放（與停收政策連動）。

第二批進度：
- [x] Admin 校正決策寫入 UI（`5daeb93`）
- [x] Feed 搜尋 `?q=`（`2b0c05f`）
- [x] Docker 補驗：F05 稽核/purge 實跑、PG integration 27 檔 117 通過、docker build＋app container smoke（health/ready/feed?q/admin 皆 200、vote 503 停收如設計；一次性容器已清理）

## 第三批工作範圍（2026-12-14 續，使用者選定 A+B+C+D）

- A. Feed category 篩選（`?category=`）＋ pg_trgm index migration（018），PG 實跑驗證。
- B. Admin 建立校正申請 UI（一般＋停權兩路徑），補完建立→盲審→套用閉環。
- C. 前端語法檢查腳本（零依賴 `node --check` 全 public JS）＋CI 步驟。
- D. 備份腳本（pg_dump custom＋保留清理，dry-run 參數），盡可能實跑驗證。

第三批進度：
- [x] A. Feed category 篩選＋pg_trgm index（`28c2088`；migration 018 已在 PG 實跑，rollback = DROP INDEX 三條）
- [x] E. 正式票決策包（`docs/vote-storage-decision-packet-v1.md`，待裁定 D-vote-1～5）
- [x] 高敏感度護欄：正規化阻擋＋Final Review 宣告（`4818428`，migration 019）

第四批驗證：migrate 至 019 後 PG integration 27 檔 117 通過；`npm test` **639 檔 3,207 通過、0 跳過**（含 8 個 phase payload 測試更新）。一次性 PG 已清理。
- 2026-12-14 第五批驗證：`npm test` **640 檔 3,210 通過、0 跳過**。Puppeteer 真裝置模擬（375×844 明暗＋1280）逐頁目視通過：暗色模式可讀、搜尋/Admin 表單對齊 token、無水平溢位（`scrollWidth=375`、offenders=0）。截圖存 `I:\WinTemp\opencode\shots\`（不入 repo），一次性伺服器已停。

## 第五批工作範圍（2026-12-14 續，使用者選美術收尾包）

- 補搜尋列/分類選單/Admin 表單樣式（對齊 CSS token，取代瀏覽器預設外觀）。
- 暗色模式（`prefers-color-scheme` 覆寫 token）。
- Favicon（`public/favicon.svg`＋路由）＋inline SVG icon（搜尋等關鍵按鈕）。
- 截圖巡檢：headless Chrome 375px/1280px 檢查主要頁面版面（結果存外部目錄，不入 repo）。

第五批進度：
- [x] 樣式對齊：搜尋列/分類/Admin 三表單補 `mvp-form` 與專屬 CSS；橫幅/晶片/個資提示色票 token 化（修暗色下硬編碼棕色不可讀）

## 第六批工作範圍（2026-12-14 續，使用者回饋：手機優先、社群化、字少）

- 手機底部 tab 列（首頁/探索/建立 FAB/我的），<720px 隱藏頂部文字導覽。
- 移除全站 auth 橫幅渲染（說明改放 FAQ）；隱藏 demo 切換列；主頁說明段落收掉或縮短，細節移 FAQ。
- Feed 窄欄（36rem 單欄置中）、卡片圓角加大、主按鈕漸層 pill。
- 改版前後以 puppeteer 真裝置模擬截圖比對（375 明暗＋1280）。
- [x] 暗色模式：`prefers-color-scheme: dark` token 覆寫（puppeteer 真裝置模擬驗證明暗兩版）
- [x] Favicon：`public/favicon.svg`＋14 頁 link＋路由；搜尋鈕 inline SVG icon
- [x] 375px 溢位巡檢：量測確認無溢位元素（先前 `--window-size` 截圖裁切為最小寬度假象，已用真模擬釐清）；430px 以下 actions 獨佔一行
- [x] 第七批馬卡龍色系：霧藍底＋薄荷主色＋晴空藍＋奶油黃＋珊瑚（明暗 token 同步），主按鈕/FAB 改薄荷→晴空藍漸層，favicon 同步漸層；puppeteer 375 明暗＋首頁目視通過，`npm test` 641 檔 3,214 通過
- [x] 第八批狀態/主題分色：狀態徽章（收集中=薄荷、已公開=晴空藍、鎖定期=奶油黃、結束=灰藍、取消=珊瑚）全 token 化；分類色點（一般=薄荷、生活=奶油黃、職場=藍、其他=淡紫）加在探索/首頁卡片；種子已公開問卷截圖驗證（藍徽章＋黃色點），`npm test` 641 檔 3,215 通過
- [x] 第九批辨識度修正（使用者選三項全做）：淺色 muted/danger 文字加深至 WCAG AA（實測 4.68/4.61:1）、收集中徽章加呼吸點（reduced-motion 關閉）、首頁卡背景統一白色（裝飾漸層退場，徽章色承載狀態）；`npm test` 641 檔 3,215 通過
- [x] 第六批：底部 tab 列（見 `6611ccf`；橫幅停用、demo 列隱藏、lead 精簡、FAQ 新增隱私問答、窄欄 feed＋漸層 pill；17 個文案 guard 隨改版更新）

## 第四批工作範圍（2026-12-14 續）

- E. 正式票儲存決策包（docs-only）：威脅模型、讀者清單、候選方案比較、接受條件、需使用者裁定的編號決策。
- 高敏感度護欄最小實作：正規化阻擋變體（只擴現行 high_sensitivity 概念，不自創分類）＋Final Review 自我宣告（前端必勾、migration 記錄宣告時間、後端選填不破壞既有呼叫）。
- 不做：分類 allowlist（產品分類屬決策，列入決策包問題）、管理員人工停權端點（治理設計需另案）。
- [x] B. Admin 建立校正申請 UI（`a97a4ce`）
- [x] C. 前端語法檢查＋CI 步驟（`e39c446`，40 檔通過）
- [x] D. 備份腳本（`e39c446`；容器網路實跑產生 82KB dump，pg_restore --list 驗證 176 TOC entries）

## 進度紀錄

- [x] 工作樹分包提交（`2dce012` gitignore、`cab0ab1` R5 包；未 push）
- [x] skipped 測試清理（14 個皆為 Phase 301/303 明確退役區塊，刪除後定向 8 檔 72 測試通過）
- [x] F05 唯讀稽核腳本（`scripts/audit-f05-split-rows.mjs`，READ ONLY 交易；PG 實跑待辦——Docker daemon 未啟動）
- [x] 過期資料清理腳本（dry-run）（`scripts/purge-expired-data.mjs`，`--apply` 才刪、單交易；PG 實跑待辦）
- [x] 部署骨架（Dockerfile/CI/compose；YAML 已驗證，docker build 待 daemon 啟動後補驗，CI 待首次 push 驗證）
- [x] Spread Score stub 統一（service 只傳時間窗，score 由 repo 交易內重算；型別改為可選，admin 定向 90 測試通過）
- [x] 全套測試驗證＋最終回報（見下）

## 驗證紀錄

- 2026-12-14 skipped 清理：8 檔定向 vitest 72 passed；`npm run typecheck` exit 0。
- 2026-12-14 Spread Score：typecheck exit 0；admin 5 檔 90 passed。PG 路徑原已在交易內重算，本批僅消除 service 端死值與誤導命名。
- 2026-12-14 F05 稽核＋過期清理腳本：`node --check` 雙雙通過；source-guard 5 測試通過（含無 DATABASE_URL 時 exit 1 的行為測試）。Docker daemon 未啟動，PG 實跑未執行，待 staging 補驗。
- 2026-12-14 部署骨架：`docker-compose.yml` 與 CI YAML 經 python yaml 解析通過；`npm run ops:audit-f05` 無 DATABASE_URL 時正確 fail-closed。docker build / CI 實跑待環境驗證。
- 2026-12-14 Admin 唯讀頁：新增 `/admin`＋`admin-page.js`（token 僅記憶體、pagehide 清除、textContent 渲染）；3 個測試通過。寫入型決策 UI 未做。
- 2026-12-14 第二批 Admin 決策 UI：review-context 檢視、獨立提交決定、approved 後套用（correction_pending 走停權套用端點）；6 個測試通過。盲審由 API 強制，未定案不顯示計數。
- 2026-12-14 第二批 Feed 搜尋：`?q=` 標題/描述比對（上限 100 字、PG ILIKE escape、in-memory 同語意）、explore 頁搜尋列；定向 5 檔 27 測試通過，Phase 303 home-feed 契約不變。搜尋字不寫入任何 log/storage。
- 2026-12-14 最終驗證：`npm run typecheck` exit 0、`npm run build` exit 0、`npm run migrate:check` exit 0（17 檔）、`npm test` **633 檔 3,181 通過、0 跳過**（接手時 631 檔 3,172 通過 / 14 跳過）。PG integration 與 docker build 因 Docker daemon 未啟動未實跑。
- 本批 commits（未 push）：`2dce012` gitignore、`cab0ab1` R5 包、`4163223` skipped 清理、`302c52c` Spread Score、`95d9fef` 營運腳本、`d9ee0ae` 部署骨架、`03ac032` Admin 頁，及本交接更新。
- 2026-12-14 第二批驗證：Docker（postgres:17-alpine disposable @55439）實跑 migrate 001–017、F05 稽核 0 findings、purge dry-run/apply 對合成過期 session 計數與刪除正確；`test:integration` 27 檔 117 通過；`docker build` 成功，production 容器 smoke 中 health/ready、`GET /polls/feed?q=`、`/admin` 皆 200，正式票維持 503。最終 `npm test` **635 檔 3,192 通過、0 跳過**。CI workflow 待首次 push 驗證（未 push）。
- 第二批 commits（未 push）：`5daeb93` Admin 決策 UI、`2b0c05f` Feed 搜尋，及本交接更新。
- 2026-12-14 第三批驗證：migrate 至 018 後 `test:integration` 27 檔 117 通過；`npm test` **637 檔 3,200 通過、0 跳過**；typecheck、`check:frontend`（40 檔）exit 0。備份腳本容器實跑＋`pg_restore --list` 驗證通過；一次性容器/網路/備份目錄已清理。CI 待首次 push 驗證。
- 第三批 commits（未 push）：`28c2088` category+index、`a97a4ce` Admin 建立申請、`e39c446` 語法檢查+備份，及本交接更新。
- 2026-12-14 第六批驗證：`npm test` **641 檔 3,214 通過、0 跳過**；typecheck、`check:frontend` exit 0。Puppeteer 真模擬改版前後比對（375 明暗＋1280 桌面）逐頁目視通過：橫幅/demo 列消失、底部 tab＋FAB 到位、feed 窄欄單欄、桌面 tab 列正確隱藏。

## 第十批工作範圍（2026-12-14 續，使用者選定盤點五刀中的第 2–4 刀）

- 第 2 刀（身分基礎）：session 中心 API 與 `/profile` UI（清單/單一撤銷/撤銷其他裝置）、
  `GET /users/me/export`、匿名化帳號刪除（`DELETE /users/me`）、管理員動態撤銷
  `POST /admin/users/:id/revoke-sessions`（新 `user:write` 權限＋稽核，migration 020）、
  production 缺 resolver 啟動拒絕、順手修品質回饋 status 守門（GAP-3）。
- 第 3 刀（營運盲區）：經 scrubber 的 request log（pattern-only）、`GET /metrics` 聚合計數、
  scheduler `--watch` 常駐模式、備份 sidecar＋offsite 複製＋`ops:verify-backup`、compose scheduler/backup。
- 第 4 刀（staging 骨架）：CI 加 docker build、`docker-compose.staging.yml`＋`deploy/Caddyfile`、
  `docs/staging-deployment-runbook-v1.md`。未 push、未建真主機（缺 operator 輸入，見硬化文件「尚未完成」）。
- 明細與隱私邊界：`docs/auth-session-center-and-ops-hardening-v1.md`。

第十批驗證：`npm test` **645 檔 3,248 通過、0 跳過**；typecheck、`check:frontend`（41 檔）、
`migrate:check`（20 檔）exit 0；PG integration **27 檔 119 通過**（migration 020 實套＋新 repo/匿名化案例）；
docker build 成功，一次性容器 smoke：health/metrics 200、投票停收 503、sessions 未登入 401、
admin 撤銷無憑證 401/持 `user:write` 200、watch 排程多批＋SIGTERM exit 0、備份 verify `ok:true`（172 TOC）。
一次性容器/網路/image 已清理。未 commit、未 push（待使用者明確指示；分支尚無 upstream）。

## 第十一批工作範圍（2026-12-14 續，使用者選定 A2–A5）

- A2 Abuse Review：013 四表接線（建案/指派/處置/事件連結＋`/admin` 區塊），新權限 `abuse:read/write`，
  行為者需 `admin_users` active 列；處置僅記錄、不直接執行動作（D-vote-5 另案）。無新 migration。
- A3 Server 瘦身：42 asset＋11 頁面分支收斂為 `FRONTEND_ASSET_FILES`/`STATIC_PAGE_FILES` 表；
  JSON/靜態加 nosniff＋Referrer-Policy；`/metrics` 可選 `WWW_METRICS_TOKEN`。
- A4 還原演練：`ops:restore-drill`（dump→還原隔離庫→migrate→五表列數→清理），CI 以 built image 實跑。
- A5 API 參考：`docs/api-reference-v1.md`＋守門測試。明細見 `docs/abuse-review-and-server-hardening-batch-11-v1.md`。
- A6 Mock 退場：live 路徑的品質 preview、假 follow 按鈕、資格 placeholder 已刪（demo 的 ui_state 預覽保留），
  刪除 `TRUST_LEVEL_PREVIEW_COPY` 與其測試檔；投票成功一律走真實品質回饋 mount。
- 未做：push、真 staging（待指示/輸入）。

第十一批驗證：`npm test` **650 檔 3,261 通過、0 跳過**（含 A6）；PG integration **122 通過**；
typecheck、migrate:check（20）、check:frontend（41）exit 0；docker build、base/staging compose config、
CI YAML 解析通過；drill 本機實跑 `ok:true`。未 commit、未 push。

## 第十二批工作範圍（2026-12-14 續，使用者選定先下一批＝營運小件＋purge＋CI 硬化）

- `TRUSTED_PROXY_IPS` 支援 CIDR（IPv4/IPv6，invalid 項目丟棄=fail-closed 方向）；
  staging overlay 釘選 default subnet `172.28.0.0/16`，runbook 同步改寫。
- `GET /health/live`（不連 DB）；`/metrics` 新增 Prometheus text format（`?format=prometheus` 或 Accept）。
- compose `purge` profile：每日一輪，預設 dry-run，`WWW_PURGE_APPLY=1` 才刪過期 rows。
- CI：`permissions: contents: read`、`npm audit --omit=dev --audit-level=high`、compose config 驗證步驟。
- 明細見 `docs/batch-12-ops-hardening-v1.md`。途中修掉自己新寫的兩個 bug（運算子優先級少括號、`BigInt.parseInt` 不存在），typecheck＋定向測試已驗。

第十二批驗證：`npm test` **650 檔 3,265 通過、0 跳過**（新增 CIDR×2、health/live、metrics format）；
typecheck、migrate:check（20）、check:frontend（41）exit 0；docker build 成功；compose config（含 purge profile 與 subnet）解析通過；CI YAML 解析通過。未 commit、未 push。

## 第十三批工作範圍（2026-12-14 續，盤點五刀中的 Playwright E2E）

- 新增 `@playwright/test` production-mode E2E（`e2e/production-flow.spec.ts`）＋CI `e2e` job：
  註冊→登入→建問卷→停收斷言→收集 shells→session 中心→abuse 佇列→登出，另測 health/metrics。
- 錨點修正：creator origin 在 production 新增 loopback http 例外（非 loopback 仍拒絕）；
  `/health/live` 補入 metrics pattern 白名單。明細見 `docs/batch-13-playwright-e2e-v1.md`。

第十三批驗證：本機 E2E **2 passed**；`npm test` **650 檔 3,266 通過、0 跳過**；typecheck、audit（prod 0）exit 0；遠端 CI 以 push 後 run 為準。

## 第十四批（2026-12-14 續）：Demo/Live 收斂評估（14A，僅文件）

- 盤點 `?live=1`（public 32/tests 49）、`demoOnly`（41/36）、`ui_state`（24/20）、demo slug 與 demo chrome 標頭的影響面與檔案清單。
- 分階段計畫：14B live-first 預設 → 14C demo slug/假 payload 退場 → 14D ui_state 可選退場；每階段獨立驗證。
- 明細見 `docs/demo-live-convergence-assessment-v1.md`。本階段無行為變更、未 commit 前的驗證同第十三批。

## 第十四批 14B（2026-12-15 續）：Live-first 預設

- 建立頁/我的問卷移除 `parseLiveApiMode` 閘門：一律走真實 creator API（production 走 `www_session`，
  本機走既有 creator_session bootstrap）；`?live=1` 參數仍被接受但不影響行為，站內連結改無參數路徑。
- 文案常數與 HTML fallback 同步改為登入後建立敘述（banner/hint/FAQ/login）；歷史守門測試斷言改為新結構等價檢查。
- E2E 改走建立頁 UI 表單建問卷（取代 API 直打）；並修掉 E2E 抓到的 CSS 真 bug
  （`#poll-description:empty{display:none}` 使描述欄位永遠不可見）。
- 保留至 14C：demo slug/假 payload、`submitCreatePollDemo` 與 demo success 渲染、ui_state 預覽、demo chrome 標頭。

## 第十四批 14C（2026-12-15 續）：Demo slug/假路徑退場

- Server 移除 demo slug 頁面允許（`/vote/demo` 等回 400）；前端 `PUBLIC_MVP_DEMO_POLL_SLUG` 同步退場。
- Vote/result/create 頁移除 demoOnly 假資料分支（假詳情/假提交/假成功渲染/`submitCreatePollDemo`）；
  my-polls 靜態 mock 儀表板（HTML 表格＋wire 函式）退場，只剩 live panel。
- Demo 身分標頭退場：`X-User-Id` 注入（vote/jury/report/quality-feedback）與種子 voter id（`resolvePublicMvpUserId`）全刪，
  瀏覽器身分一律走 same-origin session；`demo:public:local` 改 production 模式＋ephemeral 憑證並印出操作流程。
- 保留至 14D：ui_state 預覽系統、demo nav switch、`parseLiveApiMode` 相容匯出、結果頁 demo intro 常數。

## 第十四批 14D（2026-12-15 續）：ui_state 與 demo nav 退場

- `ui_state` 預覽系統退場：mock 狀態解析/假 payload/終態 mock/橫幅/預覽連結全刪，
  vote/result/create 頁只渲染真實 API payload；`public-mvp-demo.js` 整檔刪除（server asset 註冊同步移除）。
- Demo nav switch 退場：`?nav=` 與 `data-nav="logged-in-mock"` 不再切換導覽模式，
  header 一律以真實登入狀態讀取結果為準；各頁靜態 switch 段落移除；
  `isPublicDemoChromeAllowed` 已刪（`isLocalDemoHostname` 保留給本機 creator bootstrap）。
- 驗證：`npm test` **648 檔 3,243 通過**；E2E **2 passed**；typecheck、check:frontend（40 檔）exit 0；
  遠端 CI 全綠（run 49340365700）。雙模收斂至此完成。
