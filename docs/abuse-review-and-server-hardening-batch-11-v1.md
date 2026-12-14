# 第十一批：Abuse Review 佇列、Server 靜態瘦身、還原演練與 API 參考（A2–A5）

日期：2026-12-14。範圍：盤點建議的 A2（abuse review 接線）、A3（server 靜態瘦身＋小硬化）、
A4（自動還原演練）、A5（API 參考文件），以及同批完成的 A6（mock 退場）。不含 D-vote 決策、push。

## A2 Abuse Review 佇列（migration 013 四表，無新 migration）

依 `docs/abuse-review-runbook-v1.md` 既有設計接線 `abuse_review_cases/actions/case_events`：

| 端點 | 權限 | 行為 |
|---|---|---|
| GET `/admin/abuse-cases` | `abuse:read` | 佇列（`status/limit/cursor`，游標分頁） |
| POST `/admin/abuse-cases` | `abuse:write` | 建案；可帶 `event_ids` 連結既有稽核事件（不存在回 400） |
| GET `/admin/abuse-cases/:caseId` | `abuse:read` | 案件＋處置紀錄＋事件連結 |
| POST `/admin/abuse-cases/:caseId/actions` | `abuse:write` | 記錄處置並推進狀態（見下） |
| POST `/admin/abuse-cases/:caseId/events` | `abuse:write` | 冪等連結稽核事件 |

- 行為者與被指派者必須是 `admin_users` 的 active 列（與更正流程一致，FK 亦然）；
  憑證註冊表有帳號但無 `admin_users` 列的站點管理員會收到 403 `ADMIN_NOT_ACTIVE`，需營運方事先 seed。
- 狀態推進：assign/request_context→`investigating`；warn/limit/suspend/restore→`actioned`；
  dismiss/resolve→結案並寫 `resolved_at`（終態後僅 `appeal_received` 可再開啟→`appealed` 並清 `resolved_at`）；
  escalate 在 open 時→`investigating`，其餘維持。
- **處置僅記錄**：`suspend`/`restore` 等 action 不直接變更問卷或帳號狀態（執行動作為 D-vote-5 另案）。
- Appeal 案件以 `appeal_of_case_id` 連結原案（`case_type` 必須為 `appeal`）；「由不同管理員覆核」
  目前是 runbook 指引，未做硬性阻擋。
- `/admin` 新增案件佇列/建案/處置區塊；憑證仍只存頁面記憶體，渲染走 textContent。
- 與 incidents 的連結只允許既有 `abuse_audit_events` id；metadata 維持無選項資訊的既有約束。

## A3 Server 靜態瘦身與小硬化

- 42 段 `/frontend/*.js|css` 手寫分支＋11 段頁面分支收斂為 `FRONTEND_ASSET_FILES`（精確集合）
  與 `STATIC_PAGE_FILES` 兩張表＋通用 handler；路徑穿越靠集合精確比對（檔名不可含 `/`）。
  新增 `tests/http/frontend-assets.test.ts`：`public/frontend/` 每個檔都必須 served，未知 asset 回 404。
- JSON 與靜態頁回應加 `X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`
  （靜態頁既有 CSP/no-store 不變）。
- `/metrics` 可選 `WWW_METRICS_TOKEN`：設定後需 `Authorization: Bearer <token>`，不符回 404（不洩漏端點存在）。
- 13 項歷史 source-guard 測試已改為對新表結構的等價斷言（意圖不變：該 asset 有註冊、經 sendPublicFile）。

## A4 自動還原演練（ops:restore-drill）

`scripts/restore-drill.mjs`：pg_dump → checksum/TOC → 建立 `www_drill_<timestamp>` 隔離庫 →
pg_restore `--exit-on-error` → 對還原庫重跑 migrate → 五張營運表列數與來源比對 → 刪除演練庫
（`--keep` 保留）。工具經 PG* env 傳連線資訊，URL 與密碼不打印；清理在 finally 必跑。
CI 的 pg-integration job 新增以 built image（`--network host`）執行 drill。
本機已實跑：五表列數一致、`ok:true`、演練庫無殘留。前提是來源庫已靜止（維護窗或測試庫）。

## A5 API 參考

`docs/api-reference-v1.md` 依 `server.ts` 實際路由分組索引（健康/帳號/建立者/公開讀取/參與/
回饋檢舉陪審/管理員/靜態頁），`tests/docs/api-reference-doc.test.ts` 斷言每個端點字串存在。

## A6 Mock 退場（live 路徑已由真功能取代者）

`public/frontend/policy-ui-placeholders.js` 原同時承載政策文案與多種 mock。
盤點後退場範圍（demo-only 且有橫幅標示的 `ui_state` 預覽系統保留）：

- 品質回饋 preview（停用 chips＋「展示用，尚未開放」）：投票成功一律改走真實
  `mountPostVoteQualityFeedback`（含 demo 模式），刪除 `renderVoteQualityFeedbackPreview`
  與 `QUALITY_FEEDBACK_PREVIEW`。
- 假 follow 按鈕：刪除投票成功頁的 `renderVoteSuccessPolicyExtras` 與結果頁收集中
  的 follow 面板（功能不存在就不在 live 頁放停用按鈕）；`ui_state=followed/ineligible`
  demo 預覽保留。
- 資格 placeholder 面板：刪除 `renderEligibilityPlaceholderPanel` 與投票頁 live 路徑的
  靜態資格清單（真實 pre-vote hints 已由 `official-vote-pre-vote-hints` 掛載）；demo 的
  ineligible 預覽面板保留。
- `TRUST_LEVEL_PREVIEW_COPY`：無 runtime 使用且文案過時，刪除常數與其專屬測試檔。
- 結果頁 glossary 保留；`renderResultPagePolicyExtras` 簽名簡化為 `{skipGlossary}`。

## 驗證紀錄

- `npm test` **650 檔 / 3,261 通過、0 跳過**（含 A6 測試更新與刪除過時 preview 測試）；PG integration **122 通過**（含新 abuse-review 3 項）；
  typecheck、migrate:check（20）、check:frontend（41）exit 0。
- docker build 成功；base 與 staging compose `config -q` exit 0；CI YAML 解析通過。
- drill 本機實跑 `ok:true`（172 TOC、20 migrations、五表一致）。

## 尚未完成

- D-vote-1～5、OIDC/passkey 選型、
  abuse action 的實際執行效果（停權/下架）、真 staging 主機與 push（皆待裁定/指示）。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
