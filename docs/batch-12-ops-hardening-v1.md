# 第十二批：營運小件（CIDR 信任代理、health/live、Prometheus metrics、purge 排程、CI 硬化）

日期：2026-12-14。範圍：使用者選定的「先下一批」（營運三小件＋purge 排程＋CI 硬化）。
不含：Playwright E2E、demo/live 雙模收斂（各自獨立一批）、push、真 staging。

## 內容

1. **Trusted proxy CIDR**：`TRUSTED_PROXY_IPS` 現在接受精確 IP 或 CIDR（IPv4/IPv6）
   （如 `172.28.0.0/16`）。解析失敗的項目丟棄（該代理不被信任、其 forwarded 標頭被忽略，
   與既有精確 IP 行為一致）。staging overlay 已釘選 default 網路 subnet `172.28.0.0/16`，
   觀念上直接信任整個網段，不必再釘固定 IP（subnet 與主機衝突時須同步改 overlay 與 env）。
2. **Health 分工**：新增 `GET /health/live`（只回 `{status:"ok"}`，不連 DB）；
   `/health/ready` 維持 DB readiness；舊 `/health` 保留（含 milestone）。
3. **Prometheus metrics**：`/metrics` 在 `Accept: text/plain` 或 `?format=prometheus` 時回
   Prometheus text（`www_requests_total{method,route,status_class}`、`www_uptime_seconds`），
   否則維持 JSON。token 門檻對兩種格式一致。
4. **Purge 排程**：compose 新增 `purge` profile 服務（每日一輪）。預設 dry-run 只印
   已過期計數；`WWW_PURGE_APPLY=1` 才刪除已過期 rows（範圍：過期 sessions 與
   `closes_at` 已過的 token，含官方票 token 的 `closes_at+180d`；計票總數永不觸碰）。
5. **CI 硬化**：workflow `permissions: contents: read`；unit job 新增
   `npm audit --omit=dev --audit-level=high`（目前 prod 0 漏洞）與 base/staging
   compose `config -q` 驗證（dummy env，required 變數齊全檢查）。

## 驗證紀錄

- `npm test` 與定向測試以最後一次實跑為準（見 takeover 第十二批驗證行）。
- docker build 成功；base/staging compose（含 `--profile purge`）`config` 解析後
  subnet 釘選與 purge 指令正確呈現；CI YAML 解析通過。

## 尚未完成

- Playwright E2E、demo/live 雙模收斂（各自獨立一批）
- D-vote-1～5、OIDC/passkey 選型、abuse action 實際執效果、真 staging 主機與 push

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
