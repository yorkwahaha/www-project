# Staging Deployment Runbook v1（骨架，未上線）

狀態：**僅檔案骨架 + 本機 container smoke 已驗證；尚無 staging 主機執行過本手冊。**
發布立場維持 `RELEASE_NO_GO`，正式票停收不變。操作前必讀
`docs/operator-invitation-runbook.md`（憑證保管與撤銷紅線）與
`docs/auth-session-center-and-ops-hardening-v1.md`（第十批範圍）。

## 操作方必須先提供（缺一停工）

| 輸入 | 說明 |
|---|---|
| 主機 + 網域 | staging host、DNS A/AAAA 指向主機、防火牆只開 80/443 |
| `WWW_DOMAIN` / `CADDY_EMAIL` | Caddy 自動 TLS 用；未備妥前只能用 http 內部驗證，不得宣稱 HTTPS 已驗 |
| `.env`（不進 git） | `POSTGRES_PASSWORD`（強隨機）等，見下方清單 |
| 憑證註冊表 | `USER_AUTH_CREDENTIALS_JSON`、`ADMIN_AUTH_CREDENTIALS_JSON`（站點管理員需含 `user:write` 才能用動態撤銷端點） |
| Offsite 備份目標 | `www-backups-offsite` 卷同步到主機外的方式（rsync/restic/雲端同步擇一，由營運方設定，未設定不算異地備份） |
| 人員 | 部署操作者、覆核者、值班/客服窗口（runbook 內的 [待填] 欄位） |

## 環境變數清單（staging .env）

```text
POSTGRES_USER=www
POSTGRES_DB=www_project
POSTGRES_PASSWORD=<強隨機，勿寫入 repo>
WWW_DOMAIN=<staging domain>
CADDY_EMAIL=<ops email>
LOGIN_SESSION_ALLOWED_ORIGINS_JSON=["https://<staging domain>"]
USER_AUTH_CREDENTIALS_JSON=<JSON 陣列，只存 token_sha256，見 operator runbook 2.2>
ADMIN_AUTH_CREDENTIALS_JSON=<JSON 陣列，permissions 依需要含 correction:read/correction:write/user:write/abuse:read/abuse:write（權限最小化）；只存 token_sha256；另注意 abuse/correction 的實際操作者還需在 DB 有 admin_users active 列（且該 user_id 本身要先存在於 users）>
WWW_METRICS_TOKEN=<選填強隨機；設定後 /metrics 需 Authorization: Bearer，未設定時只能在受控網路讀取>
TRUSTED_PROXY_IPS=172.28.0.0/16（overlay 已釘選 default 網路 subnet，CIDR 信任整個網段；若該網段與主機衝突，改 overlay 的 subnet 並同步改此值；留空時限流以代理位址計數）
WWW_BACKUP_RETENTION_DAYS=14
BACKUP_INTERVAL_SECONDS=86400
```

憑證產生（離線、受信任設備執行；明文只交付受邀者，伺服器只存 SHA-256）：作法見
operator runbook §3，勿把明文寫入 shell 歷史、指令列參數或本手冊。

## 啟動步驟（staging host 上，repo checkout 後）

```bash
docker compose -f docker-compose.yml -f docker-compose.staging.yml --profile migrate up migrate
docker compose -f docker-compose.yml -f docker-compose.staging.yml up -d
docker compose -f docker-compose.yml -f docker-compose.staging.yml --profile backup up -d backup
# 選填：每日過期清理（預設 dry-run 只印計數；WWW_PURGE_APPLY=1 才刪除已過期 sessions/tokens）
docker compose -f docker-compose.yml -f docker-compose.staging.yml --profile purge up -d purge
```

- `scheduler` 已是常駐服務（`--watch`，60 秒一批）；`app` 只發布 loopback，
  對外流量一律經 Caddy；`www-backups-offsite` 卷需按上方目標同步到主機外。

## 驗收（逐項留收據，未過不得宣稱 staging 完成）

1. `https://<WWW_DOMAIN>/health` 與 `/health/ready` 200（經 Caddy TLS）。
2. `node scripts/check-no-vote.mjs https://<WWW_DOMAIN>`（停收檢查：投票頁與三條提交入口 503）。
3. 受邀帳號走註冊→登入→`GET /users/me/sessions`→`POST /users/me/sessions/revoke-others` 全流程；
   管理員以 `user:write` 執行 `POST /admin/users/:id/revoke-sessions` 後舊 Cookie 立即 401，
   且 `abuse_audit_events` 出現 `admin_user_sessions_revoked`。
4. `/metrics` 只應在受控網路讀取（未啟用網段限制前不得對外宣傳其存在）。
5. 備份：容器內 `node scripts/backup-pg.mjs` 後 `node scripts/verify-backup.mjs /backups/www-*.dump`
   回 `ok:true`；並做一次隔離庫還原演練（程序見 launch-local-candidate R5 收據）。

## 回退

- 應用：切回上一版 image tag 重啟 app/scheduler；migration 020 是 additive CHECK 擴充，
  應用回退不需回退 migration（舊程式不寫入新事件類型即可）。
- 寫入異常時：先在 Caddy 停寫或停 app，保持停收語義；不得切回會收票的舊版本當回退包
  （見 launch-local-candidate R5 注意事項）。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
