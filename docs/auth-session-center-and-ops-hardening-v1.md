# 第十批：Session 中心、帳號匯出/刪除與營運硬化（第 2–4 刀）

日期：2026-12-14。範圍對應全面盤點的第 2、3、4 刀（身分產品化基礎、營運盲區、staging 骨架）。
不包含：第 1 刀正式票儲存重設計（D-vote-1～5 仍待裁定，`submissionsPaused: true` 維持不變）、
OIDC/passkey/Email 供應商選型、真實 staging 主機建置、push（見「尚未完成」）。

## 第 2 刀：身分與帳號

新增 API（皆經 `UserAuthResolver`；production 不接受 `X-User-Id`）：

| 端點 | 行為 |
|---|---|
| `GET /users/me/sessions` | 本人作用中工作階段清單（建立/到期/最後使用/是否目前裝置），不含 digest |
| `DELETE /users/me/sessions/:sessionId` | 撤銷本人單一工作階段；非本人或不存在一律 404；撤銷目前裝置時清 Cookie |
| `POST /users/me/sessions/revoke-others` | 撤銷其他全部裝置，保留目前 Cookie（無 Cookie 時撤銷全部） |
| `GET /users/me/export` | 匯出帳號、trust/status、資格欄位、作用中工作階段元數據；不含任何投票/選項資訊（平台本就不儲存） |
| `DELETE /users/me` | 需 `{ "confirm": true }`；匿名化（清除顯示名稱與出生年月/地區、trust 降為 low）並停權，再撤銷全部工作階段並清 Cookie；冪等。使用者列本身保留，因 polls/陪審/治理紀錄參照它（見 migration 002 FK 與稽核保留政策） |
| `POST /admin/users/:userId/revoke-sessions` | 動態撤銷（免重啟）：需 admin `user:write` 權限與 `reason_code`；回傳撤銷數，並寫 `abuse_audit_events`（`admin_user_sessions_revoked`，actor 只存 SHA-256） |

- Cookie 變更操作在 production 接線時強制 Origin allowlist（沿用 login session 設定）；
  限流新增 `account_write` bucket，稽核 route pattern 對 sessionId 脫敏。
- `createHttpServer` 防呆：`APP_ENV=production` 且未傳 `userAuthResolver` 時啟動直接拒絕，
  不再預設掉回 test `X-User-Id` 解析器。`createAppWithPollService` 同步改為明確傳 env resolver。
- 順帶修 operator runbook GAP-3：`submitQualityFeedback` 現在先檢 `users.status === 'active'`。
- 前端：`/profile` 新增「登入裝置與帳號資料」區（清單、撤銷其他裝置、匯出下載、兩段式刪除確認）；
  `/admin` 新增「撤銷使用者登入工作階段」表單。依然不使用 local/sessionStorage，渲染全走 textContent。
- Migration 020 僅擴充 `abuse_audit_events` 的 `event_type` CHECK 清單（新事件類型），無新表/欄位；
  rollback 見 migration 註解。Bearer 邀請憑證註冊表仍是 env 快照（改 env 需重啟所有實例），但已發出的
  Cookie 工作階段現在可經上述端點即時動態撤銷——runbook GAP-1 的工作階段部分已解，憑證註冊表部分未解。

## 第 3 刀：營運盲區

- 結構化 request log：`src/logging/request-log.ts` 只輸出 method、route **pattern**、status、result、
  整數 duration、分鐘精度時間桶，經既有 scrubber 且 fail-closed（payload 含 forbidden key 即丟棄）。
  路由 pattern 是固定白名單對映，poll/user/session id 與 query 字串永不入 log。
  production-like 入口（APP_ENV 未設或 production）啟用 stdout JSON line；dev/test 預設靜默，測試可注入 sink。
  投票/參考回答的既有 diagnostic 維持 test-only、不進 stdout。
- `GET /metrics`：process-local 聚合計數（method+pattern+status class、總數、uptime），
  僅在明確啟用時存在；key 同樣只用 pattern。重啟即歸零，不是持久紀錄。
- Scheduler 常駐：`--watch --interval-ms <1000..3600000>` 迴圈模式（SIGINT/SIGTERM 優雅中止、
  失敗批次只印固定訊息並繼續下輪、摘要無 poll id）。compose 的 scheduler 已改為常駐服務。
  一次性模式與 exit code（0/1/2）維持不變。
- 備份：dump 產生 `.sha256` sidecar；`WWW_BACKUP_OFFSITE_DIR` 設定時複製 dump+sidecar 到第二路徑；
  新增 `npm run ops:verify-backup`（checksum + `pg_restore --list` TOC 計數，不還原、不需 DATABASE_URL）。
  compose 新增 `backup` profile（每日一備、保留天數可調，兩個命名卷）。
  注意：offsite 卷仍需營運方同步到主機外，未設定前不算異地備份。

## 第 4 刀：staging 骨架（檔案與本機驗證，無真主機）

- CI 新增 `docker build` 步驟（`pg-integration` job 本就包含 migrate + 整合測試）。
- `docker-compose.staging.yml` + `deploy/Caddyfile`：Caddy 終止 TLS 反代到 app，
  app 本身維持 loopback 發布；操作輸入與步驟見
  [`staging-deployment-runbook-v1.md`](./staging-deployment-runbook-v1.md)。
- 本機已驗證：docker build、容器內 migrate 至 020、health/metrics 200、投票頁與正式票 API 仍 503、
  sessions 未登入 401、無憑證 admin 撤銷 401、持 `user:write` 撤銷 200、watch 排程多批推進與
  SIGTERM exit 0、備份+offsite 複製+verify（sidecar_ok、172 TOC entries）。一次性容器已清理。

## 尚未完成（需使用者/營運方輸入，不得宣稱完成）

1. OIDC/passkey/Email 供應商選型與金鑰/網域設定；公開自助註冊、防大量開戶與復原流程的產品決策。
2. 真實 staging 主機、網域 DNS、TLS、secrets 注入、值班/客服人員、`TRUSTED_PROXY_IPS` 靜態 IP 釘選
   （Caddy 動態 IP 未釘選前，限流以代理位址計數）。
3. Push 到 origin 並讓遠端 CI 實跑（本批僅本機等價驗證；分支尚無 upstream）。
4. Offsite 卷到主機外的同步目標與保留政策、RPO/RTO、容量目標。
5. 第 1 刀正式票儲存協議與 D-vote-1～5、分類 taxonomy（D-vote-4）、人工停權端點（D-vote-5）。

## 驗證紀錄

- `npm run typecheck`、`npm run check:frontend`（41 檔）：exit 0。
- `npm test` 與 PG integration 數字見 takeover-handoff 第十批驗證行（以最後一次實跑為準）。
- 以上紀錄未包含真憑證、真實使用者資料或含票流量。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
