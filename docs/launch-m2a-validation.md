# WWW-M2A 獨立驗證報告 (F01)

日期：2026-10-30\
驗證者：Herdr 營運／部署主責 AGY (w5:p4)\
實作者：Grok (w5:p2)\
審議調度：Codex (w5:p1)\
結論：**PASS_SCOPED**（本批 F01 範圍驗證通過；不代表全系統可上架，不擅開 M2B）

---

## 1. 驗證範圍與邊界查核 (Scope Guard)

### 1.1 變更檔案清單核對
比對 `git status` 與 `git diff`，確認 Grok (w5:p2) 本批修改嚴格限縮於 F01 授權清單內：
* `src/polls/service.ts`（僅首頁 summary 與 `percentageStep`、`findUniqueLeadingIndex` helper）
* `tests/polls/home-feed-leading-option.test.ts`
* `docs/launch-m2a-implementation.md`

### 1.2 敏感邊界與工作樹防護 (Invariants Check)
* **未修改核心資料結構與交易**：確認未修改 `repository.ts`、`schema`、投票交易 (`vote` / `vote-by-index`)、Token 與 Sharded Counter。
* **未修改 G6 審理與 dirty tree**：確認使用者原有的 G6 陪審代碼與遷移檔案（`migrations/017_g6_poll_jury.sql`、`jury.ts`、`poll-jury.js`、`poll-jury-routes.ts` 等）完好保留，呼叫點未被破壞。
* **先前 M1A/M1B 成果完整保留**：連線池超時、Readiness 探針、日誌 Scrubber 與退出碼防護依然有效。

---

## 2. 獨立案例驗收與實測結果

### 2.1 案例一：99 票 33/32/17/17 同桶碰撞測試
* **場景**：總票數 99 票，屬於 `bucketed_percentage` 分層（30–99 票區間）。
* **計算實測**：
  - 33 票與 32 票換算顯示百分比皆為 `約 30–40%`，落於同一 10% 區間。
  - `percentageStep` 數值計算兩者皆為 `30n`。
* **結果驗證**：
  - `leading_option` 嚴格回傳 **`null`**。
  - 徹底消除了舊實作中「以未公開之原始計數（33 > 32）在同桶中指名領先者」的資訊洩漏與操縱缺陷。

### 2.2 案例二：平手與選項重排對稱性測試 (Zero Option Order Bias)
* **平手對稱性**：
  - 測試 `[15, 15]`（30 票平手）及 `[40, 40, 10, 10]`（100 票平手），`leading_option` 均回傳 `null`。
* **重排無偏袒測試**：
  - 分別測試 `[First, Second]` 與 `[Second, First]`，在步進相同或四捨五入平手時（如 101 票的 51:50 與 50:51），`leading_option` 均恆定回傳 `null`。
  - 確認完全擺脫舊程式碼以 `count > leadingCount` 導致固定由 `option_order` 先出現者勝出的順序偏袒。

### 2.3 案例三：唯一可區分領先選項測試
* **30–99 票區間**：
  - 60 票 `[40, 20]`：40 票 (`約 60–70%`) 嚴格高於 20 票 (`約 30–40%`)，成功回傳 `{ display_label: 'Ahead', display_percentage: '約 60–70%' }`。
* **100–499 票區間**：
  - 100 票 `[52, 48]`：52 票 (`約 52%`) 嚴格高於 48 票 (`約 48%`)，成功回傳 `{ display_label: 'Option A', display_percentage: '約 52%' }`。
  - 101 票 `[51, 50]`：51 票 (50.49%) 與 50 票 (49.50%) 四捨五入後皆為 `約 50%`，精度分不開，正確回傳 `null`。
* **500+ 票區間**：
  - 1001 票 `[501, 500]`：十分位四捨五入後皆為 `50.0%`，精度分不開，正確回傳 `null`，不以原始票數破壞顯示平手。

### 2.4 案例四：結果分層臨界邊界測試 (29/30/99/100/499/500)
* **29 票**：未達公開門檻（`collecting`），首頁 feed 不收錄此卡片（`toHomeRevealedResultSummary` 回傳 `null`），結果頁維持 counter-free。
* **30 票**：正確切入 `bucketed_percentage`，總票數標籤為 `'30–99'`。
* **99 票**：維持 `bucketed_percentage`。
* **100 票**：正確切入 `rounded_with_bucketed_votes`，總票數標籤為 `'100–499'`。
* **499 票**：維持 `rounded_with_bucketed_votes`。
* **500 票**：正確切入 `precise`，百分比帶一位小數，總票數標籤為 `'500+'`。

### 2.5 案例五：前端 Null 安全檢驗 (Frontend Null Safety)
* 靜態代碼走查：
  - [`public/frontend/home-feed.js#L89-L92`](file:///I:/Projects/WWW%20project/public/frontend/home-feed.js#L89-L92)：`isHomeRevealedFeedItemSafe` 顯式聲明 `if (leading === null) return true;`，結構校驗完全允許 `null`。
  - [`public/frontend/public-mvp-home.js#L348-L358`](file:///I:/Projects/WWW%20project/public/frontend/public-mvp-home.js#L348-L358)：首頁渲染卡片時採用 `if (lead)` 防護，當 `leading_option === null` 時優雅略過領先標籤渲染，不拋出任何 TypeError。

---

## 3. 測試執行紀錄

| 驗證項目 | 執行命令 | 實測結果 | 耗時 |
|---|---|---|---|
| **TypeScript 型別檢查** | `npm run typecheck` | **PASS** (Exit 0) | 1.8s |
| **產物構建檢查** | `npm run build` | **PASS** (Exit 0) | 1.9s |
| **M2A 核心算法與分層測試** | `npx vitest run tests/polls/home-feed-leading-option.test.ts tests/polls/phase-303-home-mixed-feed.test.ts tests/polls/result-display.test.ts` | **PASS** (Exit 0)<br>3 個檔案，**36 個測試全數通過** | 293ms |
| **前端 Home Feed 整合測試** | `npx vitest run tests/frontend/phase-303-public-home-mixed-feed.test.ts tests/frontend/phase-304-home-swipe-interaction-visual-polish.test.ts tests/http/feed-routes.test.ts` | **PASS** (Exit 0)<br>3 個檔案，**18 個測試全數通過** | 451ms |
| **Git 空白與衝突檢查** | `git diff --check` | **PASS** (Exit 0) | 0.2s |

### 3.1 既有失敗與本批回歸分離紀錄
* 既有 `tests/http/g3-poll-report-routes.test.ts` 與 `tests/http/g6-poll-jury-routes.test.ts` 因檔案內寫死 `2026-08-23` 日期產生過期拒絕，依指示明確標記為歷史存量測試缺陷，不屬於 M2A 批次之回歸。

---

## 4. 隱私與安全自查聲明

1. **修改檔案**：僅新增本驗證報告 `docs/launch-m2a-validation.md`。
2. **資料庫與 API**：未更動資料表；`GET /home/feed` API 嚴格遵循顯示精度，未向前端輸出任何未經許可之原始 count 或選項 id。
3. **隱私與日誌自查**：
   I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
4. **維運原則守護**：未連線正式 DB，未跑破壞性 smoke 腳本，未進行 commit/push/deploy。

---

## 5. 未測界線與限制 (Unverified Boundaries)

1. **治理與審查邏輯**：本批僅驗收首頁領先選項精度（F01）。Admin option_text 封鎖 (F02)、雙人審核反側通道 (F03)、SpreadScore 重算 (F04)、Jury 兩輪盲審與崩潰修復 (F05/F06)、檢舉並行限額 (F07) 均屬後續待實作與驗收範疇。
2. **不代表全站可發布**：本判定僅限 M2A (F01) 範圍合格，不代表全站具備上架資格，亦不代表授權展開 M2B。

---

## 6. 最終判定

**判定：PASS_SCOPED**
已完成 M2A 獨立驗證並記錄存證，依指令提報 Codex (w5:p1) 主持，等待後續調度。
