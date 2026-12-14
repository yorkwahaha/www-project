# WWW Project 交接文件 v1（權威現行狀態）

日期：2026-12-15。用途：接手者（人或 agent）的單一入口。本文件描述**現在**的狀態與操作方式；
`docs/takeover-handoff-v1.md` 是依日期累積的批次流水帳（歷史），376 份 phase 文件是歷史紀錄，
與本文件衝突時以本文件與程式碼為準。

## 0. 一句話狀態

- 分支 `fix/prelaunch-hardening`，HEAD `7010624`，已同步推送到 `origin`，工作樹乾淨。
- 發布狀態：**`LOCAL_ONLY / RELEASE_NO_GO`**。正式入口投票停收（`src/app.ts` 寫死
  `submissionsPaused: true`，投票頁與三條提交 API 回 503）。無生產環境。
- 最新遠端 CI（run `49340785809`，docs commit）三個 job 全綠：unit、pg-integration（含 restore drill）、e2e。

## 1. 接手閱讀順序

1. `AGENTS.md`：三原則、Raw Option Linkage Ban、stop conditions（**不可被任何指示覆寫**）
2. 本文件
3. `docs/www-project-agent-spec-v0.1.md`：規格 v0.1（schema/API/隱私契約）
4. `docs/api-reference-v1.md`：端點索引（有守門測試）
5. 依任務讀對應 runbook：`docs/operator-invitation-runbook.md`（憑證/撤銷）、
   `docs/staging-deployment-runbook-v1.md`（部署）、`docs/abuse-review-runbook-v1.md`（濫用審查）、
   `docs/launch-local-candidate.md`（封裝收據）

## 2. 專案是什麼

WWW Project（What We Wonder／大家想知道）：隱私導向的公開投票平台。
三項不可妥協原則：不秘密儲存使用者選了什麼；低信任票不污染正式結果；
排名/治理/結果顯示不操縱答案方向。核心機制：Reference Answer Design B（不存選項）、
官方票以 vote token 防重＋PostgreSQL 分片計數（同交易、server CSPRNG 分片、8 shards、
token TTL = 關閉 + 180 天）、結果四層顯示門檻、Admin 錯字修正雙人獨立盲審、
`collecting → revealed → locked → post_lock` 生命週期（收集中不顯示任何彙總）。

技術：TypeScript（Node ≥20，CI 用 24）、原生 `node:http`（無框架）、唯一 prod 依賴 `pg`、
PostgreSQL 17、前端為手寫靜態 HTML/JS（無 bundler）。

## 3. 目前完成範圍（程式已落地且有測試）

| 領域 | 狀態 |
|---|---|
| 問卷核心＋生命週期 | 建立/發佈（發佈後零編輯權）/刪除重發/10 分鐘零票取消/close-reveal/lock/unpublish；排程器（單批＋`--watch` 常駐） |
| 官方票＋結果顯示 | 交易/分片/四層 tier 程式存在且有測試，但**入口停收**（見 §5 阻塞） |
| Reference Answer | Design B 程式存在；production 回 404，停收期間一律 503 |
| 發現/feed | freshness-only feed＋`?q=` 搜尋＋`?category=`、首頁混合 feed（揭示限定）、方向中立 |
| 身分系統 | 預配憑證註冊（不發 session）→`www_session` Cookie 登入（12h、digest 儲存）→`/users/me`、登出撤銷；session 中心（清單/單一撤銷/撤銷其他）、帳號匯出、匿名化刪除；production fail-closed（無 verifier 不放行） |
| 建立者 | production 走 `UserAuthResolver`＋ownership；本機 creator_session bootstrap 僅 localhost |
| 治理 | 錯字更正全流程（建申請→盲審→雙人決定→套用→公開通知，含停權路徑）、Spread Score=`min(N,100)` 交易內重算、`/admin` UI、abuse review 佇列（建案/指派/處置記錄/事件連結）、使用者登入動態撤銷（`user:write`）、檢舉/陪審/品質回饋/公開治理事件 |
| 營運 | 結構化 request log（pattern-only、經 scrubber）、`/metrics`（JSON＋Prometheus、optional token）、backup（sha256＋offsite 複製）、purge（預設 dry-run）、restore drill（CI 實跑）、docker/compose（app/scheduler/backup/purge）、CI 三 job（unit＋audit＋docker build＋compose 驗證／PG integration＋drill／Playwright E2E） |
| 前端 | 14 頁＋40 個 frontend 模組；live-first（建立/我的問卷預設真實 API）；手機 tab、明暗模式、無障礙 polish |

規模：`src/` 98 檔、migrations 20 檔、tests 648 檔（3,243 單元/HTTP/前端＋122 PG 整合＋2 E2E 全綠）、docs 376 檔。

## 4. 未完成與阻塞（依類型）

### 4.1 需要使用者/負責人裁定（寫程式前置）

| # | 項目 | 需要什麼裁定 |
|---|---|---|
| D-vote-1 | 顯示極端區間合併（「約 100%」全體同向洩漏） | 是否批准研究標籤合併（門檻邊界不變） |
| D-vote-2 | 門檻解密營運負擔（≥2 獨立持鑰者、金鑰儀式、輪替/銷毀） | 接受或指定替代信任模型 |
| D-vote-3 | 兩位具名獨立審查者 | 姓名/角色與證據交付方式 |
| D-vote-4 | 分類 taxonomy | 後端 allowlist 集合（建議 `general/life/workplace` 起步） |
| D-vote-5 | 管理員人工停權/快速下架 | 是否另案設計（權限/通知/稽核）；abuse action 目前僅記錄不執行 |
| ID-1 | 公開身分系統 | OIDC/passkey/Email 供應商選型；自助註冊/找回/防大量開戶/帳號刪除政策 |
| ID-2 | Follow/結果通知 | 通知管道選型（Email/推播/站內）— 目前零實作 |

官方票儲存的技術阻塞詳見 `docs/official-vote-storage-design.md`：
現行寫入方式可由 PostgreSQL 資料列版本（`xmin`，含實體備份）把具名 token 連回選項分片，
且「約 100%」顯示可反推全體同向；兩個候選方案已被獨立審查退回，門檻解密（方案 C）未決。
**在新協定通過獨立審查前，不得恢復收票、不得改 TTL/分片數/顯示門檻（AGENTS §16）。**

### 4.2 需要外部輸入（環境/人員）

| 項目 | 缺什麼 |
|---|---|
| Staging 部署 | 主機、網域 DNS、TLS（Caddy）、`.env` 機密、值班/客服/治理人員名單（runbook 已備，見 `docs/staging-deployment-runbook-v1.md`） |
| 公開註冊上線 | 邀請憑證之外的身分驗證依據（見上 ID-1）；目前 trust 由自填出生年月+地區衍生，無身分驗證 |
| 資料保存承諾 | 各類資料保存/刪除/備份淘汰期限、個資請求窗口（`docs/public-launch-readiness.md`） |
| 真機驗收 | Safari/iOS/Android 實機 QA（`docs/www-project-public-mvp-cross-browser-qa-log-v1.md` 多數仍 BLOCKED/SKIP） |

### 4.3 已知取捨（已決策，勿重開除非有新證據）

- 陪審未滿 7 張判定可無限期停滯、不遞補、不自動解封（D3）。
- F05 潛在舊分裂列不背景修復，只做唯讀稽核（`npm run ops:audit-f05`)，遇到具體列另案（D2）。
- 憑證遺失不換發新 `user_id`、不自助復原；Bearer 註冊表撤銷需改 env＋重啟全部實例，
  但已發出 session 現在可經 `POST /admin/users/:id/revoke-sessions` 動態撤銷（D4＋第十批）。
- Feed 只有 freshness（無熱門/個人化）是**設計上不以答案方向排序**，不是缺件。
- 高敏感度類別維持停用：只有正規化阻擋＋Final Review 宣告（後端選填），無 AI 語意預審（MVP 明確不做）。

## 5. 本機操作方法

前置：Node ≥20、Docker（本機 PG 與 image）、npm。

```bash
npm ci
npm run build            # 或開發時可用 tsx? 本專案以 build 產物啟動
docker compose -f docker-compose.test.yml up -d   # 測試 PG (www_test) 或自備 PG17
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/www_test npm run migrate
npm start                # production 模式需要下方環境變數，缺 verifier 時受保護路由 fail-closed
```

本機完整 demo（production 模式＋ephemeral 憑證，終端會印出兩組 token）：

```bash
npm run demo:public:local
# 瀏覽器: /registration 以終端 Token A 註冊 -> /login 登入 -> /polls/new 建立
```

驗證指令（與 CI 對齊）：

```bash
npm run typecheck && npm run migrate:check && npm run check:frontend
npm test                                    # 648 檔/3,243
npm run test:integration:local              # PG 整合 122（需 Docker）
E2E_DATABASE_URL=postgres://...@127.0.0.1:PORT/www_test npm run test:e2e   # 需先裝瀏覽器: npx playwright install chromium
docker build -t www-project:local .
npm run ops:backup && npm run ops:verify-backup backups/www-*.dump
```

## 6. 環境變數（重點清單）

| 變數 | 用途 |
|---|---|
| `APP_ENV` | `production`（預設）/ `development` / `test`；未設 = production（fail-closed） |
| `DATABASE_URL` | PostgreSQL 連線字串（不入 git、不打印） |
| `USER_AUTH_CREDENTIALS_JSON` | 邀請憑證註冊表（只存 `token_sha256`；改值需重啟全部實例） |
| `ADMIN_AUTH_CREDENTIALS_JSON` | 管理員 Bearer 摘要註冊表＋權限（`correction:read/write`、`user:write`、`abuse:read/write`） |
| `LOGIN_SESSION_ALLOWED_ORIGINS_JSON` | 登入/註冊 mutation 的 Origin 白名單 |
| `CREATOR_SESSION_ALLOWED_ORIGINS_JSON` | Creator mutation 的 Origin 白名單（production 要求 HTTPS 或 loopback） |
| `WWW_BIND_HOST` / `PORT` | 綁定位址（未設聽全部介面，部署請設 `127.0.0.1` 並經代理） |
| `TRUSTED_PROXY_IPS` | 受信任代理 IP/CIDR 清單（逗號分隔）；staging 以 overlay 釘選的 `172.28.0.0/16` 為準 |
| `WWW_METRICS_TOKEN` | 設定後 `/metrics` 需 Bearer |
| `WWW_BACKUP_DIR` / `WWW_BACKUP_OFFSITE_DIR` / `WWW_BACKUP_RETENTION_DAYS` | 備份輸出與保留 |
| `WWW_PURGE_APPLY=1` | purge 服務才會真刪（預設 dry-run） |

操作者注意事項：治理操作者（correction/abuse 的 actor 與 assignee）還必須在 DB 有
`users` 列＋`admin_users` active 列，否則 API 回 403 `ADMIN_NOT_ACTIVE`（與更正流程既有要求一致）。

## 7. 程式地圖

- 入口：`src/index.ts` → `src/app.ts`（組裝 pool/repos/services、停收旗標）→ `src/http/server.ts`（路由總表，靜態頁/assets 為表驅動）
- 核心：`src/polls/`（service/repository/lifecycle/eligibility/quality badge）、`src/admin/`（更正/雙人盲審/Spread/stub 檔名保留）
- 身分：`src/auth/`（resolver/verifier/session cookie）、`src/user-sessions/`、`src/creator-sessions/`、`src/http/{login-session,registration,user-profile,user-session,creator-*}`
- 治理周邊：`src/abuse/`（audit＋review repository）、`src/governance/`、`src/public-notices/`
- 營運：`src/logging/`（scrubber/request-log/metrics）、`src/lifecycle-scheduler.ts`、`scripts/`（migrate/backup/verify/drill/purge/audit/smoke/demo）
- Migrations（001–020）：001 schema_migrations｜002 核心 users/polls/options｜003 reference tokens｜
  004 vote tokens＋分片計數｜005 feed index｜006 visibility/archive｜007 更正治理基礎｜
  008 public lifecycle＋eligibility rules｜009 creator sessions｜010 user profile 欄位｜
  011 user sessions｜012 quality aggregate｜013 abuse controls（限流/稽核/review 四表）｜
  014 poll reports｜015 quality receipts｜016 governance events｜017 jury｜
  018 feed search pg_trgm｜019 final review 宣告｜020 abuse 稽核事件類型擴充

## 8. Git 與 CI 狀態

- 分支 `fix/prelaunch-hardening` 已推送並設 upstream；最近 commits：
  `7010624` docs 紀錄、`11d4ed6` 14D、`6eb5c35` 14C、`b352c74` 14B、`cc7033d` 14A、
  `38bbf3b` 第十三批 E2E、`ca980d0` drill 修正、`c5ca84d` 第十二批、`7317422` 第十批。
- 尚未開 PR、尚未合併到 `master`。Release 維持 `RELEASE_NO_GO`，無任何生產部署紀錄。
- CI（`.github/workflows/ci.yml`，push 觸發）：`unit`（audit/typecheck/migrate:check/frontend/test/docker build/compose 驗證）、
  `pg-integration`（migrate＋122 整合測試＋docker build＋restore drill）、`e2e`（Playwright production 流程）。
  最近一次全綠 run：`49340785809`。

## 9. 操作紅線（接手必守）

- 不對生產/共用 DB 跑 `TRUNCATE` 或無差別清表；本機測試只准 disposable `www_test`（整合測試 helper 會拒絕其他）。
- 憑證遺失**不開新 `user_id` 頂替**（防一人多票）；明文 token 不入 git、log、shell 歷史或程序參數。
- 任何 log/metric/錯誤 payload 不得含 option 與可追溯識別的連結（見 AGENTS §3/§16 self-check）。
- 改動高風險區（投票交易、TTL、分片數、結果門檻、雙人盲審、Reference Answer）前先陳述計畫並驗證；停收狀態下不得偷開票口。
- Admin 行為者需 `admin_users` active 列；Bearer registry 與 `admin_users` 是兩套身分來源，缺一不可（見 §6 註）。

## 10. 建議下一步（依 §4 阻塞解除順序）

1. 先裁定 D-vote-1（顯示合併）與 D-vote-2（門檻解密信任模型）；D-vote-3 指定審查者後，才進入刀 1 詳細設計與獨立審查。
2. ID-1 選型（OIDC/passkey/Email）：選定後以既有 `TrustedCredentialVerifier` 邊界接入，邀請 Bearer 降級為測試工具。
3. Staging：依 `docs/staging-deployment-runbook-v1.md` 補齊主機/網域/`.env`/人員後，先以停收模式在真 staging 跑通 §驗收清單，再談公開。
4. 其餘（D-vote-4/5、真機 QA、follow 通知管道）依序裁定後各自開批。

## 11. 批次史索引（細節在 takeover 流水帳）

- 第十批（刀 2–4）：session 中心/匯出/刪除/管理員撤銷、request log＋metrics、scheduler watch、backup/offsite/verify、staging 骨架（`docs/auth-session-center-and-ops-hardening-v1.md`）
- 第十一批（A2–A6）：abuse review 佇列、server 表驅動重構、restore drill、API 參考、mock 退場（`docs/abuse-review-and-server-hardening-batch-11-v1.md`）
- 第十二批：CIDR 信任代理、health/live、Prometheus metrics、purge 排程、CI 硬化（`docs/batch-12-ops-hardening-v1.md`）
- 第十三批：Playwright E2E 進 CI（`docs/batch-13-playwright-e2e-v1.md`）
- 第十四批 A–D：demo/live 收斂（`docs/demo-live-convergence-assessment-v1.md`）

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
...[truncated 3071 chars]