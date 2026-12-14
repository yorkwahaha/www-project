# 第十四批評估：Demo/Live 雙模收斂盤點（先評估，不改行為）

日期：2026-12-14。目的：盤點 `?live=1` / demo slug / `ui_state` 預覽等雙模機制的影響面，
作為分階段退場的依據。本文件不改變任何 runtime 行為。

> 狀態更新（14B 已完成）：建立頁/我的問卷已改 live-first（`?live=1` 保留接受但不再是閘門，
> 站內連結全改無參數路徑，文案改為登入後建立）；E2E 改走建立頁 UI 表單建立問卷。
> 並修掉 E2E 抓到的真 bug：`#poll-description:empty {display:none}` 使描述欄位永遠不可見。
> 下方「分階段退場計畫」14B 內容即已落地範圍；14C/14D 尚未做。
>
> 狀態更新（14C 已完成）：demo slug 頁面路由退場（`/vote/demo` 等回 400）、
> vote/result/create 的 demoOnly 假資料路徑與 `submitCreatePollDemo` 已刪、
> my-polls 靜態 mock 儀表板退場、demo 身分標頭（`X-User-Id` 注入與種子 voter）退場
> （一律走 same-origin session）、`demo:public:local` 改 production 模式＋ephemeral 憑證。
> 保留至 14D：`ui_state` 預覽系統、demo nav switch、`parseLiveApiMode` 相容匯出。
>
> 狀態更新（14D 已完成）：`ui_state` 預覽系統退場（mock 狀態解析/假 payload/橫幅/預覽連結全刪，
> 頁面只渲染真實 API payload）、demo nav switch 退場（`?nav=` 與 `data-nav` 不再切換導覽模式，
> header 一律以真實登入狀態為準）、`public-mvp-demo.js` 與 `isPublicDemoChromeAllowed` 已刪。
> 至此雙模收斂完成：瀏覽器身分只有 same-origin session 一條路。

## 現況盤點（2026-12-14 量測， occurrences 計數）

| 機制 | public | src | tests | scripts | 做什麼 |
|---|---:|---:|---:|---:|---|
| `?live=1`（`parseLiveApiMode`） | 32 | 0 | 49 | 0 | 建立頁/我的問卷預設走 mock 送出（不寫 DB），加 `?live=1` 才呼叫真 API |
| `demoOnly` 分支 | 41 | 0 | 36 | 0 | 投票/結果/我的問卷成功與渲染改用假 payload（`getDemoPollDetail` 等） |
| `ui_state` 預覽 | 24 | 0 | 20 | 0 | 以 query 參數展示假狀態（collecting/revealed/…），橫幅標示展示用 |
| `isPublicDemoChromeAllowed`/`demoHeaders` | 21+6 | 0 | 6 | 0 | localhost 限定 demo 身分標頭，餵給品質回饋/檢舉/陪審的 demo 送出路徑 |
| demo slug `demo` | 2 | 2 | 2 | 0 | server 允許 `/vote/demo`、`/results/demo` 頁面路由（假問卷） |
| `?demoVoter=` | 1 | 0 | 1 | 0 | demo 第二身分切換 |
| `seedLocalPublicDemoData` | 0 | 0 | 0 | 3 | 本機 demo 腳本種子（seed 真 voter/poll 供 demo 流程用） |

主要檔案：`public/frontend/public-mvp-demo.js`（demo slug/假 payload/live 判斷）、
`create-poll-page.js`＋`my-polls-page.js`（`parseLiveApiMode` 閘門）、
`vote-page.js`/`result-page.js`（demoOnly 分支）、`policy-ui-placeholders.js`（ui_state 系統）、
`src/http/server.ts`（demo slug 頁面允許），以及引用 `?live=1` 連結的靜態頁與文案模組
（`auth-state-copy.js`、`creator-flow-copy.js`、`explore-page.js`、`public-mvp-ui.js` 等）。

不在退場範圍：server 的 test-mode `X-User-Id`（單元/smoke 的 API 種子基礎設施，非使用者面）；
`creator_session` 本機發行器（同上）；已退役的 legacy `/polls` 寫入（410，批次 65C-B 已完成）。

## 為何可以收斂

- Production 流程已完整且有 E2E 覆蓋（第十三批：註冊→登入→建問卷→停收→結果→session→abuse 佇列）。
- 「預設不寫 DB 的建立頁」是新進者最大的認知陷阱；demo 假成功路徑與真實流程長期雙軌並存，
  文案（FAQ/demo 交接文件）已多次需要對齊修正。
- Demo slug 假問卷頁可由真實 feed/explore 與 E2E 種子資料取代其展示目的。

## 分階段退場計畫（每階段獨立 commit＋驗證）

- **14A（本文件）**：盤點完成，無行為變更。
- **14B Live-first**：建立頁/我的問卷改以登入後真 API 為預設；`?live=1` 保留接受但成為 no-op
  （舊書籤不壞）；未登入導向 `/login` 而非 mock 成功。同步把「瀏覽器建立問卷」加入 E2E 覆蓋。
  影響：`create-poll-page.js`、`my-polls-page.js`、相關文案與約 49 處測試引用。
- **14C Demo slug/假 payload 退場**：移除 server 的 demo slug 頁面允許、投票/結果頁的 demoOnly
  假資料路徑、home demo 卡片改連真實 feed；demo chrome 標頭機制退場後，
  本機 demo 改用第十三批的 production 種子腳本流程（`demo:public:local` 改為種子真資料＋production 登入）。
  影響：`public-mvp-demo.js` 大半、`vote-page.js`、`result-page.js`、`scripts/demo-public-local.mjs` 與文件。
- **14D ui_state 預覽退場（可選最後）**：移除 placeholders 的 ui mock 系統與各頁整合；
  狀態展示改由 E2E/種子真實生命週期資料承擔。影響最大（phase 文件測試群），若仍需要離線展示可永久保留。

## 風險與相容

- 外部書籤/舊文件連結含 `?live=1`：14B 後參數被接受但忽略，不壞。
- `/vote/demo`、`/results/demo` 連結在 14C 後回 404：需在文件注明，demo 卡片先改連接方式。
- 每階段驗收：`npm test`＋PG integration；14B 起加 E2E 建立頁的瀏覽器流程。

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
