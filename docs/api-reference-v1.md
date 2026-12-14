# WWW Project API Reference v1

盤點基準：`src/http/server.ts` 實際路由（第十一批）。規範本文以
`AGENTS.md` 與 `docs/www-project-agent-spec-v0.1.md` 為準；此文件只做端點索引，
欄位細節不在此重述。守門測試 `tests/docs/api-reference-doc.test.ts` 斷言下表端點字串存在。

注意：正式入口目前 `submissionsPaused: true`，投票頁與三條提交 API 一律 503（見
`docs/official-vote-storage-design.md`）；Reference Answer 在 production 解析器下回 404。

## 健康與可觀測性

| Method | Path | Auth | 備註 |
|---|---|---|---|
| GET | `/health` | 公開 | 存活檢查（舊版，含 milestone） |
| GET | `/health/live` | 公開 | 存活檢查（不連 DB） |
| GET | `/health/ready` | 公開 | DB readiness，失敗回 503 固定格式 |
| GET | `/metrics` | 啟用時公開；設定 `WWW_METRICS_TOKEN` 時需 `Authorization: Bearer` | pattern 聚合計數（JSON，或 `?format=prometheus` / `Accept: text/plain` 回 Prometheus text），未啟用回 404 |

## 帳號、登入與工作階段

| Method | Path | Auth | 備註 |
|---|---|---|---|
| POST | `/registration` | 邀請憑證 Bearer | 只建帳號，不發 session |
| POST | `/login/session` | 邀請憑證 Bearer | 換發 `www_session` Cookie |
| DELETE | `/login/session` | Cookie（冪等清 Cookie） | 撤銷目前工作階段 |
| GET | `/users/me` | 使用者登入 | 只回 `user_id` 與 `display_name` |
| GET | `/users/me/profile` | 使用者登入 | 出生年月（月）與居住地區 |
| PUT | `/users/me/profile` | 使用者登入 | 全量替換兩欄位，可清除 |
| GET | `/users/me/sessions` | 使用者登入 | 本人作用中工作階段清單（無 digest） |
| DELETE | `/users/me/sessions/:sessionId` | 使用者登入＋Origin（production） | 撤銷本人單一工作階段，非本人回 404 |
| POST | `/users/me/sessions/revoke-others` | 使用者登入＋Origin（production） | 撤銷其他全部，保留目前 Cookie |
| GET | `/users/me/export` | 使用者登入 | 匯出帳號/個資/工作階段元數據，不含投票資料 |
| DELETE | `/users/me` | 使用者登入＋Origin（production） | 需 `{confirm:true}`；匿名化＋停權＋撤銷全部登入 |

## 建立者（Creator）

| Method | Path | Auth | 備註 |
|---|---|---|---|
| POST | `/creator/session` | 本機/測試發行；production 拒絕發行，改以使用者登入解析 | local/test creator session |
| GET | `/creator/session` | 同上 | 查詢目前 creator session |
| DELETE | `/creator/session` | 同上 | 撤銷 creator session |
| POST | `/creator/polls` | Creator 身分 | 建立並發佈問卷，無發佈後編輯權 |
| GET | `/creator/polls` | Creator 身分 | 本人問卷清單（不含計數） |
| DELETE | `/creator/polls/:pollId` | Creator 身分（本人） | 刪除並可重發 |
| POST | `/creator/polls/:pollId/cancel` | Creator 身分（本人） | 發佈 10 分鐘內且零正式票才可取消 |
| POST | `/creator/polls/:pollId/close` | Creator 身分（本人） | 結束收票並進入公開揭示 |
| POST | `/creator/polls/:pollId/unpublish` | Creator 身分（本人） | 鎖定期結束後下架 |

舊 `/polls` 建立者寫入已退役，一律回 410 `LEGACY_CREATOR_WRITE_RETIRED`：

| Method | Path | 備註 |
|---|---|---|
| POST | `/polls` | 410，改用 `/creator/polls` |
| DELETE | `/polls/:pollId` | 410，改用 `/creator/polls/:pollId` |
| POST | `/polls/:pollId/cancel` | 410，改用 creator 路由 |
| POST | `/polls/:pollId/close` | 410，改用 creator 路由 |
| POST | `/polls/:pollId/unpublish` | 410，改用 creator 路由 |

## 問卷公開讀取與發現

| Method | Path | Auth | 備註 |
|---|---|---|---|
| GET | `/polls/:pollId` | 公開 | 投票前不含任何方向性訊號 |
| GET | `/polls/feed` | 公開 | freshness-only；`limit/cursor/q/category` |
| GET | `/home/feed` | 公開 | 收集中+已揭示混合 feed（揭示限定） |
| GET | `/polls/:pollId/results` | 公開 | display-safe 分層結果；收集中不讀計數 |
| GET | `/polls/:pollId/public-notices` | 公開 | 更正/停權公開通知 |
| GET | `/polls/:pollId/governance-events` | 公開 | 題目治理事件（無分數/選項資訊） |
| GET | `/governance-events` | 公開 | 近期公開治理事件 |

## 投票與參與（停收期間回 503）

| Method | Path | Auth | 備註 |
|---|---|---|---|
| POST | `/polls/:pollId/vote` | 使用者登入 | 正式票；目前停收回 503 |
| POST | `/polls/:pollId/vote-by-index` | 使用者登入 | 以 index 投票；目前停收回 503 |
| POST | `/polls/:pollId/reference-answer` | 使用者登入 | Design B；production 關閉（404），目前亦停收 |

## 回饋、檢舉與陪審

| Method | Path | Auth | 備註 |
|---|---|---|---|
| POST | `/polls/:pollId/quality-feedback` | 使用者登入且已成功投票、帳號 active | 品質標籤回饋 |
| POST | `/polls/:pollId/reports` | 使用者登入（official 資格） | 檢舉問卷 |
| GET | `/polls/:pollId/jury-assignment` | 使用者登入 | 本人陪審席次查詢 |
| POST | `/polls/:pollId/jury-judgments` | 使用者登入且 active | 提交陪審判定 |
| GET | `/jury-assignments` | 使用者登入 | 本人未結陪審案件清單 |

## 管理員（Bearer + 權限）

| Method | Path | Auth | 備註 |
|---|---|---|---|
| POST | `/admin/correction-requests` | `correction:write` | 建立一般錯字更正申請 |
| POST | `/admin/suspended-correction-requests` | `correction:write` | 建立停權問卷更正申請 |
| GET | `/admin/correction-audit` | `correction:read` | 全域更正稽核佇列（游標分頁） |
| GET | `/admin/polls/:pollId/correction-audit` | `correction:read` | 單題更正稽核 |
| GET | `/admin/correction-requests/:requestId/review-context` | `correction:read` | 盲審內容，不含他人決定 |
| GET | `/admin/correction-requests/:requestId/audit-record` | `correction:read` | 申請稽核紀錄 |
| POST | `/admin/correction-requests/:requestId/decisions` | `correction:write` | 獨立提交決定（雙人盲審） |
| POST | `/admin/correction-requests/:requestId/apply` | `correction:write` | 雙人通過後套用更正 |
| POST | `/admin/suspended-correction-requests/:requestId/apply` | `correction:write` | 停權更正套用（單交易含通知） |
| POST | `/admin/users/:userId/revoke-sessions` | `user:write` | 動態撤銷全部登入並寫稽核事件 |
| GET | `/admin/abuse-cases` | `abuse:read` | 濫用審查佇列（`status/limit/cursor`） |
| POST | `/admin/abuse-cases` | `abuse:write` | 建案，可連結稽核事件 |
| GET | `/admin/abuse-cases/:caseId` | `abuse:read` | 案件、處置紀錄與事件連結 |
| POST | `/admin/abuse-cases/:caseId/actions` | `abuse:write` | 記錄處置（assign/warn/dismiss 等） |
| POST | `/admin/abuse-cases/:caseId/events` | `abuse:write` | 連結既有稽核事件（冪等） |

## 靜態頁面（GET，`Cache-Control: no-store`＋CSP）

`/`、`/explore`、`/polls/new`、`/vote/:pollId`、`/results/:pollId`、`/jury`、
`/jury/:pollId`、`/my-polls`、`/profile`、`/login`、`/registration`、`/faq`、
`/governance`、`/admin`、`/trust-levels`、`/favicon.svg`，以及 allowlist 內的
`/frontend/*`（`public/frontend/` 檔名，見 `FRONTEND_ASSET_FILES`）。
投票頁在停收期間回 503 純文字，其餘頁面正常提供。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
