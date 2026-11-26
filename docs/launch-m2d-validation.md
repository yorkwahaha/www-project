# WWW-M2D 獨立驗證報告（F04 規格核對與政策挑戰）

- 驗證日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 實作交付者：Grok (w5:p2)
- 實作交付文件：
  - 規格核對：[launch-m2d-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-m2d-implementation.md)
  - 政策建議：[launch-m2d-policy-proposal.md](file:///I:/Projects/WWW%20project/docs/launch-m2d-policy-proposal.md)
- 驗證結論：**SPEC_AUDIT_ALIGNED / POLICY_CHALLENGED / PROD_STILL_FROZEN**（確認規格行號精確無誤；對未核准政策建議提出獨立挑戰；**產品維持凍結，禁止未核准之產品修復**）

---

## 1. 規格行號獨立核對與逐項審查

依據使用者指示，AGY 針對 Spread Score 之「公式、資料來源、高分門檻、24h 重算與 pre-apply 失敗處置」進行獨立唯讀規格查核，並核對 Grok 報告 [launch-m2d-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-m2d-implementation.md) 所列行號：

| 核對項目 | 已核准規格依據 | 現況程式碼落點 | 獨立查核判定 |
|---|---|---|---|
| **1. 提交時鎖定** | `AGENTS.md:238`<br>`docs/www-project-agent-spec-v0.1.md:471, 1212, 1241, 1661, 1670` | `src/admin/spread-score-stub.ts:12-18`<br>`src/admin/correction-service.ts:56-72`<br>`src/admin/suspended-correction-service.ts:60-78` | **符合既有 Stub 實作**。<br>建立請求時已寫入 `spread_score_at_submit = 0`、`requires_dual_admin = true`、`spread_score_locked_until = submitted_at + 24h`、`valid_until = submitted_at + 7d`。單元測試已於 `tests/admin/spread-score-stub.test.ts` 覆蓋。 |
| **2. 固定 0 恆雙人 Stub 的性質** | `AGENTS.md:241`（高分必須雙人）<br>`AGENTS.md:251-260`（雙人獨立審核）<br>`AGENTS.md:37-43`（三大原則） | `src/admin/spread-score-stub.ts:15`<br>`requiresDualAdmin: true` | **保守防護 Stub（Fail-Safe），嚴禁削弱雙審**。<br>目前對所有校正請求一律強制 `requiresDualAdmin = true`，比任何「低分單人放行」政策更為嚴格安全。在未獲使用者明文核准前，**絕不得將 `requiresDualAdmin` 改為 false 或引入單人放行邏輯**。 |
| **3. 分數計算公式與權重** | `docs/www-project-agent-spec-v0.1.md:1226-1237`<br>`docs/www-project-phase-7-3-admin-audit-log-visibility-design.md:236`<br>`docs/www-project-production-readiness-boundary-v1.md:78` | `src/admin/spread-score-stub.ts:14`<br>固定回傳 `0` | **SPEC_BLOCKED（無算式明文）**。<br>規格僅列「MVP inputs *may include*...」，完全無算術公式、無各輸入權重、無歸一化區間（0-100 或 0.0-1.0）。Phase 7.3 設計與正式上線邊界文件均明文記載「無真實 Spread Score 計算、24h pre-apply recompute still stubbed in Phase 6B」。任何由 Agent 自行補上的公式均屬臆造。 |
| **4. 輸入資料來源與桶界** | `docs/www-project-agent-spec-v0.1.md:1226-1237`<br>`AGENTS.md:57-89`（Raw Option Linkage Ban） | 無資料擷取實作 | **SPEC_BLOCKED（無資料界限）**。<br>`official vote bucket`、`participation spread bucket` 缺乏級距桶界定義；且若計算 spread 時碰觸個別選民選項連結，將嚴重違反 `AGENTS.md` §3 Raw Option Linkage Ban。 |
| **5. 「高分」數字門檻** | `AGENTS.md:241`<br>`docs/www-project-agent-spec-v0.1.md:474, 1214, 1244, 1256` | 無數字判定實作（恆 true） | **SPEC_BLOCKED（無數值門檻）**。<br>規格僅抽象宣稱「High Spread Score requires Dual-Admin Approval」，從未定義超過多少數值（例如 >= 50? >= 80?）才算「High」。依據 `AGENTS.md:245`，嚴禁在無使用者明確核准下自行設定門檻。 |
| **6. 逾 24h 重算** | `AGENTS.md:239`<br>`docs/www-project-agent-spec-v0.1.md:472, 1216, 1242` | `src/admin/correction-apply-repository.ts:105-114`<br>`src/admin/in-memory-correction-apply-repository.ts:45` | **SPEC_BLOCKED（重算行為未定義）**。<br>套用端僅檢查 `valid_until`（7 日），未比對 `spread_score_locked_until`（24 小時），亦無重算函式。但因重算公式未定、重算後是否展延 `spread_score_locked_until` 未定、重算結果欄位存儲未定，無法實作或斷言。 |
| **7. Pre-apply 失敗處置** | `AGENTS.md:240`<br>`docs/www-project-agent-spec-v0.1.md:1215, 1243` | 現有套用守門僅檢查核准狀態、Shape、有效期限（7d）、問卷狀態、文字吻合 | **SPEC_BLOCKED（失敗處置未定義）**。<br>若逾 24h 重算失敗或缺少輸入，規格**從未規定應拒絕套用（reject/error）、沿用舊分、還是維持雙人**。規格明文只對「逾 `valid_until`」強制拒絕（spec :473）。自創「逾 24h 拒絕套用」屬於擅自擴充規格。 |
| **8. 不得用於投票前排名** | `AGENTS.md:243`<br>`docs/www-project-agent-spec-v0.1.md:1246`<br>`docs/admin-correction-http.md:191`<br>`docs/www-project-phase-7-3-admin-audit-log-visibility-design.md:171-177` | `src/polls/service.ts`<br>`src/http/poll-routes.ts` | **完全符合**。<br>公開 feed 排序僅依據 freshness，不讀取 Spread Score，不支援以 Spread Score 排序或篩選。 |

---

## 2. 關於 RED 測試準備之獨立裁定

Grok 於報告中主張：
> 「因此沒有新增 RED 測試。把『逾 24h 必須拒絕套用』或『分數應變成某個數』寫進斷言，就是在規格之外自創處置。」

**AGY 獨立核對結論：完全同意 Grok 的判定。**
- 若此時撰寫一個斷言「請求超過 24 小時套用時必須拋出 `SpreadScoreExpiredError`」，將違反 spec :473（明文規定逾 7 日 `valid_until` 才拒絕，24 小時是 recompute 而非直接失效）。
- 若撰寫一個斷言「重算後的分數必須等於某數值」，將直接違反 `AGENTS.md` §10（Line 245：「Do not change Spread Score thresholds or guard behavior without explicit user approval」）。
- 現行系統中，`requires_dual_admin` 恆為 `true`，所有校正案均必須由兩位獨立管理員審查通過方可套用，已達成對高風險校正的最強防護。
- **結論：在 Codex 主持與使用者給出具體明文政策之前，保持零新增測試與產品凍結，是最符合專案紀律與隱私安全的正確處置。**

---

## 3. 對 Grok 政策建議書（launch-m2d-policy-proposal.md）之獨立審查與挑戰

針對 Grok 提出的 8 項 PROPOSED 條目，AGY 進行獨立批判與架構挑戰：

### 3.1 隱私與機密性挑戰（Items 1, 2, 7, 8）
- **肯定之處**：
  - 嚴格遵守 `AGENTS.md` §3 **Raw Option Linkage Ban**：拒絕為了計算所謂「participation spread」而讀取選民投票標記、shard 分配、或 Reference Answer 選擇。
  - 維持 F02 對 `option_text` 的絕對阻擋，防止任何語義篡改繞過治理。
  - 明確將 Spread Score 排除於 Feed 與投票前排名之外（符合 `AGENTS.md:243`）。
- **關鍵挑戰與遺漏防線**：
  - **HTTP 傳輸層機密性遺漏**：建議書中未明確重申 `spread_score_locked_until` 絕不可在 HTTP Wire 上暴露。若未來因重算展延該時間戳，致使其在 `review-context`、單筆 audit、或公告查詢中洩漏，將引發審查旁路或時鐘洩漏風險。**必須明訂：任何更新後的時間戳僅能作為 DB 內部持久化標記，嚴禁對外暴露於 REST JSON（遵照 `docs/admin-correction-http.md:168, 179`）**。

### 3.2 雙人審核挑戰（Item 3）
- **肯定之處**：
  - `requires_dual_admin` 恆為 `true`，嚴禁任何分數將其改為 `false`，完全遵守 `AGENTS.md` §2、§11。
- **關鍵挑戰**：
  - 建議書必須明文界定此處為「**MVP Phase 6B 保守過渡政策（Fail-Safe Interim Policy）**」，以保留日後 Phase 7+ 引進完整風險引擎的規格擴充空間。
  - 在套用點（apply）必須二次驗證 `assertQuorumAndApproval`，確保即便發生重算，也絕不可能繞過已完成的獨立雙審授權。

### 3.3 24 小時重算與鎖定期展延挑戰（Item 4）
- **嚴重挑戰 1：終局狀態下展延鎖定期的實質意義與冗餘性**：
  - 在 `apply()` 交易成功時，該校正請求之狀態即刻由 `approved` 變更為 `applied`（終局狀態）。
  - 一旦進入 `applied`，該請求永遠不可能、也嚴禁再次被套用。
  - 因此，將 `spread_score_locked_until` 修改為 `appliedAt + 24h`，對「防止未來再次逾期」毫無運作意義；其唯一功能是充當「曾執行過重算的標記（Audit Evidence）」。
- **嚴重挑戰 2：覆寫破壞初始鎖定時間的歷史稽核追溯（Audit Trail Overwrite）**：
  - 現行 DB 欄位 `spread_score_locked_until` 在建立時代表「初始提交時分數鎖定至何時」（`submitted_at + 24h`）。
  - 若在套用時直接覆寫該欄位為 `appliedAt + 24h`，資料庫將**永久失去初始鎖定到期時間的歷史數據**。
  - **裁定建議**：若為避免增加 Migration/Schema 欄位而妥協覆寫該欄位，必須由 Codex 主持與使用者明確接受此「初始時間戳被覆寫」之妥協；或者更理想的做法，是將重算事實記錄在 `poll_correction_logs`，而非覆寫請求表的初始鎖定時間。

### 3.4 失敗處置挑戰（Item 5）
- **肯定之處**：
  - 重算函式若拋出例外，整筆套用交易 Rollback，不更新題目、不變更狀態、不發公告，請求維持 `approved`，避免部分寫入造成的資料損壞。
  - 明確不轉移為 `expired`，正確區分「暫時性程式異常」與「7 日有效期限到期（`valid_until`）」。
- **關鍵考量**：
  - 若重算為確定性異常，請求將持續卡在 `approved` 直到超過 7 日 `valid_until`，屆時套用機制將正常轉移為 `expired`。此項處置安全、可逆且可控。

### 3.5 關鍵架構衝突挑戰：『高分禁 Apply』與『合法 Suspended Correction』之不可相容性
- **嚴重衝突分析**：
  - 依據 `docs/www-project-agent-spec-v0.1.md:1232, 1258`，「問卷處於停權狀態（suspended status）」本身即是觸發**高 Spread Score（高風險）**的必要輸入因子。
  - 停權校正機制（`AGENTS.md` §12）存在的唯一目的，是允許對因明顯錯字導致誤判停權的問卷進行最小錯字修復，並在雙人審核核准後將問卷恢復為 active（`suspended → correction_pending → active`）。
  - 若 M2D 政策或未來的 Pre-apply 守門草率將「High Spread Score」定義為「**禁止套用（Block Apply / Reject Apply）**」之阻斷條件，則**任何合法的停權校正請求將永遠無法被套用**！因為停權請求按定義必然屬於高風險/高 Spread Score。
- **正確認知與架構裁決**：
  - 在 `AGENTS.md` §10、§11 與 spec §17 中，High Spread Score 的真正作用是作為**治理審查門檻（Governance Gate，強制 Dual-Admin Approval 雙人獨立審核）**，絕非套用階段的**執行阻斷器（Execution Blocker）**。
  - 只要兩位非提案人管理員獨立審核同意，即便該請求具有高 Spread Score，在通過文字無害性、Shape 檢查、有效期限（7d）及原始文字吻合檢查後，**必須允許原子套用並恢復問卷**。
  - 任何企圖在套用階段因「分數過高」而拒絕套用的規則，均直接摧毀了 `AGENTS.md` §12 所保障的停權救濟閉環。

### 3.6 新草案三大阻塞點（Draft Blockers）
1. **缺資料放行（Fail-Open）與查詢失敗回滾（Fail-Closed）語義矛盾**：
   - 草案第 2 條提議：缺少票桶或分散度輸入時，分數退回為 0，`requires_dual_admin: true`，實質上允許套用繼續進行（Fail-Open）。
   - 草案第 5 條提議：重算函式若拋出查詢例外，整筆交易強制 Rollback，拒絕套用（Fail-Closed）。
   - **矛盾點**：資料庫查詢失敗本質上亦屬「輸入資料無法取得」。若業務上容許在「無輸入資料」時退行放行，則在「查詢失敗」時強制回滾便缺乏一致的容錯模型；反之，若系統要求嚴格資料完整性，則缺少輸入時絕不應靜默以 0 放行。
2. **停權評分在 `correction_pending` 狀態下無法取得原狀態之狀態機缺陷**：
   - 停權問卷建立校正請求時，問卷狀態已原子轉換為 `correction_pending`（`AGENTS.md` §12）。
   - 當套用階段執行 24h 重算時，若函式直接向 `polls` 表查詢 `status`，讀取到的值為 `'correction_pending'`，而非 `'suspended'`。
   - 除非額外查詢 `poll_correction_requests.status` 或新增複雜的狀態快照聯表，否則重算函式根本無法得知該問卷「原本是否處於停權狀態」，導致停權風險加權在重算時必然失效。
3. **覆寫 `spread_score_at_submit` 或 `locked_until` 破壞提交快照完整性**：
   - `spread_score_at_submit` 依欄位命名與 `AGENTS.md:238` 規定，為**提交當下（at submit）之不可變風險快照**。
   - 若為記錄「已發生重算」而直接覆寫此欄位或覆寫 `spread_score_locked_until`，將永久覆蓋初始管理員提交時所鎖定的風險數據與初始 24h 窗口，破壞長期稽核可追溯性。
   - 若需記錄重算，應新增專屬的重算欄位或記載於 `poll_correction_logs`，而非覆寫初始提交快照。

---

## 4. 白名單與邊界確認（主持放行後之防護限制）

在 Codex 主持與使用者未裁定前，**產品程式維持 100% 凍結**。若後續放行最小修復，修改邊界嚴格限制為：
1. **唯二允許修改之產品檔案**：
   - `src/admin/spread-score-stub.ts`
   - 套用前守門點：`src/admin/correction-apply-repository.ts`、`src/admin/in-memory-correction-apply-repository.ts`、`src/admin/suspended-correction-repository.ts`、`src/admin/in-memory-suspended-correction-repository.ts`
2. **絕對禁止事項**：
   - 嚴禁將 `requires_dual_admin` 改為 `false` 或加入單人放行路徑。
   - 嚴禁放寬 F02 對 `option_text` 的校正寫入封鎖。
   - 嚴禁在 HTTP 回傳或日誌中洩漏 numeric Spread Score 或 lock 時間戳。
   - 嚴禁讀取個別選民的投票選項以計算 spread（違反 Raw Option Linkage Ban）。
   - 嚴禁引入任何正式/共用資料庫連線。

---

## 5. 依據 AGENTS.md §20 規定之回報格式

### 1. 修改檔案
- 新增：[`docs/launch-m2d-validation.md`](file:///I:/Projects/WWW%20project/docs/launch-m2d-validation.md)（本獨立核對與挑戰報告）
- 新增：[`docs/launch-pg-validation-readiness.md`](file:///I:/Projects/WWW%20project/docs/launch-pg-validation-readiness.md)（獨立 PG 環境唯讀盤點報告）
- （其餘產品程式與測試檔案均維持完全凍結，無任何修改）

### 2. 新增或修改資料表
- **無**。未新增、未修改任何資料表或欄位。

### 3. 新增或修改 API
- **無**。未新增、未修改任何 HTTP API。

### 4. 隱私與完整性檢查
- 經獨立審查，Spread Score 依然維持後端內部治理使用，未暴露於 HTTP 回傳或公開 Feed。
- 未建立任何選民與選項之持久化關聯，完全遵守 Raw Option Linkage Ban。
- 雙人管理員獨立審核原則（Dual-Admin Approval）未受任何削弱。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 執行的測試或驗證
- **唯讀規格、程式碼與本機環境盤點**：
  - 查核 `AGENTS.md` §10、§11、§16、§17。
  - 查核 `docs/www-project-agent-spec-v0.1.md` Lines 436-475, 1209-1260, 1658-1674。
  - 查核 `docs/launch-m2d-implementation.md` 與 `docs/launch-m2d-policy-proposal.md`。
  - 查核本機 Docker CLI、Docker Desktop 實體、WSL2 狀態、Windows 服務與連接埠 5432。
- 遵循指示不重複執行 M2C 全量測試，真 PG 維持 BLOCKED。

### 7. 剩餘風險或待辦事項（TODOs）
1. **政策裁定待核准**：Grok 所提 `docs/launch-m2d-policy-proposal.md` 待 Codex 主持與使用者裁定。
2. **覆寫時間戳取捨**：是否接受在套用時以 `appliedAt + 24h` 覆寫 `spread_score_locked_until`，需總監裁奪。
3. **WWW-F12 待接件**：等待 Grok 提供歷史文件測試脆弱 migration 數量斷言之具體範圍與失敗證據，AGY 查核後才放行最小測試修改。
4. **真實 PG 整合驗收待外部操作員啟動 Docker Desktop 解阻**。

### 8. 是否執行 commit／push
- **否**。完全未執行 `git commit`、`git push` 或部署動作。
