# 第十三批：Playwright E2E（production 模式瀏覽器流程進 CI）

日期：2026-12-14。範圍：新增 `@playwright/test` E2E，CI 新增獨立 `e2e` job。

## 流程（e2e/production-flow.spec.ts）

以真實 Chromium、production 模式伺服器（`APP_ENV=production`）跑完整流程，不經任何 demo mode：

1. `/registration` UI 表單註冊（顯示名稱/出生年月/地區/邀請憑證）
2. `/login` UI 表單登入 → header 顯示登入身分
3. `POST /creator/polls`（Bearer 身分）建立並發佈問卷
4. 投票頁與 `vote-by-index` API 回 503 停收（`SUBMISSIONS_PAUSED`）
5. 結果頁為無計數的收集 shells（無百分比/option 欄位）
6. `/profile` session 中心列出目前工作階段並執行「撤銷其他登入」
7. Admin abuse 建案（API）後在 `/admin` 佇列 UI 可見
8. 登出後 header 身分消失；另測 `/health/live`、`/health/ready`、Prometheus metrics

## 基礎設施

- `playwright.config.ts`：webServer 自動 build＋啟動 production server（31017），
  憑證以 SHA-256 digest 形式經 env 注入（測試值僅用於 disposable DB）。
- `e2e/global-setup.ts`：僅允許 disposable 資料庫名稱（`e2e`/`_test` 結尾），
  truncate 全部業務表並 seed active `admin_users` 列（abuse 流程需要）。
- CI `e2e` job：PostgreSQL service＋migrate＋Playwright chromium（快取，cache-miss 才
  `--with-deps` 安裝），失敗時上傳 report/trace artifacts。
- Vitest 排除 `e2e/**`，兩套測試互不干擾。

## 過程中修掉的兩個真問題

1. Creator origin 在 production 拒絕 http：新增 loopback 例外（`localhost`/`127.0.0.1`/`::1`），
   非 loopback 的 http 在 production 仍拒絕（既有測試保持通過，新增 loopback 案例）。
   本機 production-mode 運作（E2E）因此可行；正式環境仍以 HTTPS origin 為原則。
2. `/health/live` 不在 metrics route-pattern 白名單（被歸類 `other`）：補入精確路徑集合。

## 驗證紀錄

- 本機：disposable PG17＋Chromium，`2 passed`（主流程＋health/metrics）。
- `npm test` 650 檔/3,266 通過；typecheck、migrate:check、check:frontend、npm audit（prod）全綠。
- 遠端 CI 以 push 後 run 為準（見 takeover 第十三批驗證行）。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
