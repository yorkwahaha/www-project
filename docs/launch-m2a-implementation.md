# WWW-M2A 實作交付（F01）

日期：2026-10-30。Writer：Grok。M1A／M1B 的 PASS_SCOPED 不是發布通過。本批未執行測試、未碰資料庫、未 commit／push／deploy。

## 方案與風險

首頁領先選項不再用原始票數。`percentageStep` 與 `formatPercentage` 共用同一套算術：30–99 是 10 百分點下限，100–499 是四捨五入的整數百分比，500 以上是十分之一百分點。只有一個選項的步進嚴格大於其他選項時才填 `leading_option`。同一步進、顯示精度分不開、或票數相同，都回 `null`。不比較格式化字串，也不把原始計數送到回應。

30／100／500 的 `getResultTier` 邊界沒有改。探索 feed 與排名沒有改。`formatCount` 沒有改。

風險：100 以上若整數或十分位百分比相同，即使原始票數或票數桶不同，首頁也不再點名。這是故意不增加核准精度。`src/polls/service.ts` 既有 G6 匯入與 `maybeOpenJuryCase` 呼叫沒有動。

前端已相容 `null`：`public/frontend/home-feed.js` 把 `leading_option === null` 視為合法，`public/frontend/public-mvp-home.js` 只在 `lead` 存在時渲染。本批不改前端。

## 基線差異

實作前 `toHomeRevealedResultSummary` 用 `count > leadingCount` 選領先，平手時留下 `option_order` 較前的選項。現在改為 `findUniqueLeadingIndex`。`formatPercentage` 改走 `percentageStep`，輸出公式與原本相同。G6 的 jury 函式與呼叫點保留。

## 已修改

- `src/polls/service.ts`（僅首頁 summary 與百分比步進 helper）
- `tests/polls/home-feed-leading-option.test.ts`
- `docs/launch-m2a-implementation.md`

未改 repository、schema、投票交易、G6 路由與 migration、admin、auth、server、package／lock、歷史文件、主 Roadmap、前端。

## 已測試

Grok 沒有執行測試。建議 AGY 只跑：

```text
npx vitest run tests/polls/home-feed-leading-option.test.ts tests/polls/phase-303-home-mixed-feed.test.ts tests/polls/result-display.test.ts
```

不要連正式資料庫。

## 1. 修改檔案

見「已修改」。

## 2. 資料表

沒有新增或修改。

## 3. API

`GET /home/feed` 的 revealed `leading_option` 在同桶、精度不足或平手時為 `null`。可唯一區分時仍是 `{ display_label, display_percentage }`。結果 API 的門檻與欄位不變，仍然沒有 `vote_count`。

## 4. 隱私與完整性

沒有把原始計數或選項 id 放進首頁 summary。排名不使用答案方向。投票交易沒有動。

## 5. 日誌／metrics／APM／錯誤 payload 自查

I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.

## 6. 測試或驗證

本輪沒有跑。命令見「已測試」。

## 7. 剩餘風險

百分比步進相同但票數桶不同時，首頁不點名。結果頁仍會顯示各自的票數區間。若產品日後要讓首頁使用票數桶做第二順位，必須另作明示決定，不能在這批加回去。

## 8. commit／push

沒有 commit，沒有 push，沒有 deploy。

## 給 w5:p4 的驗證要求

請依 WWW-M2A 驗證 `docs/launch-m2a-implementation.md`。不要改產品程式，不要跑全庫、瀏覽器或正式資料庫。通過只回驗證證據，不要宣告上架通過，也不要開 M2B。若退件，指出命令、exit code 與失敗斷言。
