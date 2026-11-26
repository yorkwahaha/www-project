# WWW-F12 獨立驗證報告（脆弱斷言修整複驗）

- 驗證日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 實作交付者：Grok (w5:p2)
- 實作交付文件：[launch-f12-implementation.md](file:///I:/Projects/WWW%20project/docs/launch-f12-implementation.md)
- 驗證結論：**PASS_VERIFIED**（脆弱斷言修整完全符合規範：核心安全契約 100% 保留、允許未來新增 migration 且強制基線 17 檔齊備、歷史文件未篡改、零 skip；13/13 測試通過，Typecheck 與 Build 全綠）

---

## 1. 變更範圍與獨立差異核對

經對比 Git 變更，Grok 的修整嚴格受限於授權之 3 個測試檔案，未修改產品程式、未篡改歷史文件：

| 測試檔案 | 原脆弱斷言 | 修整後實質斷言 | 安全契約保留核查 |
|---|---|---|---|
| [`tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts`](file:///I:/Projects/WWW%20project/tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts) | `toHaveLength(16)` / `(17)` | 替換為 `expectRequiredMigrationsPresent(sqlFiles)`，包含：<br>1. 迴圈斷言 17 個基線 migration（`001` 至 `017`）必須全數存在<br>2. `toBeGreaterThanOrEqual(17)` | • `migrate` 包含 `DATABASE_URL` 與 `schema_migrations`<br>• `smoke` 包含 `/home/feed`、`vote-by-index`<br>• `scripts/` 禁止 `deploy` 腳本<br>• 文件含 `Never commit` 等警示完全保留 |
| [`tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts`](file:///I:/Projects/WWW%20project/tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts) | `expect(sqlFiles.length).toBe(16)` / `(17)` | 替換為 `expectRequiredMigrationsPresent(sqlFiles)` | • 保持對歷史快照 `**17**` 之驗證<br>• 驗證基線 17 檔齊備且 `>= 17` |
| [`tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts`](file:///I:/Projects/WWW%20project/tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts) | `expect(sqlFiles.length).toBe(16)` / `(17)` | 替換為 `expectRequiredMigrationsPresent(sqlFiles)` | • `Raw Option Linkage Ban` 保留<br>• `result visibility` 保留<br>• `Official Vote transaction order` 保留<br>• `castOfficialVote` 與 `BEGIN` 交易斷言 100% 保留 |
| [`tests/docs/phase-313-deployment-plan-dry-run-checkpoint-doc.test.ts`](file:///I:/Projects/WWW%20project/tests/docs/phase-313-deployment-plan-dry-run-checkpoint-doc.test.ts) | 檢查歷史文件包含 `17 migration` | 維持原狀（無修改） | • 驗證歷史文件記載真實性 |

---

## 2. 獨立驗收原則逐項查核

1. **安全斷言完整保留（No Safety Regression）**：
   - 所有關於 `Raw Option Linkage Ban`、`Official Vote transaction order`、`eligibility-before-option-resolve`、`Registration no auto-login`、`Set-Cookie`、`/users/me`、`birth_year_month`、`residential_region`、`DATABASE_URL`、`BEGIN` 交易等安全斷言，均原封不動保留。
2. **允許未來新增 migration，但基線必要檔案不可缺少**：
   - 封裝函式 `expectRequiredMigrationsPresent` 明確列出 `001_phase0_schema_migrations.sql` 至 `017_g6_poll_jury.sql` 共 17 支必要檔案，缺少任何一支即會報錯。
   - 長度檢查改為 `toBeGreaterThanOrEqual(17)`，未來若新增 `018_xxx.sql` 不會再因脆弱的等值比對而引發假性紅燈。
3. **歷史查核點文件未改（No Historical Rewrite）**：
   - 經時間戳與 Git Diff 查核，歷史 Markdown 文件（`phase-313-deployment-plan-dry-run-checkpoint-v1.md`、`phase-316a-deployment-operator-input-discovery-checkpoint-v1.md`、`phase-316b-node-staging-cutover-planning-checkpoint-v1.md`）在本批次均未被修改。
4. **絕無 Skip 測試（Zero Skips）**：
   - 經搜尋，4 個測試檔案中不存在任何 `it.skip` 或 `describe.skip`。

---

## 3. 測試執行與構建驗證

### 3.1 核心 F12 測試套件
```powershell
npx vitest run tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts tests/docs/phase-313-deployment-plan-dry-run-checkpoint-doc.test.ts tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts
```
- **Exit Code**：`0`。
- **結果**：4 passed (4)，13 tests passed (13)。

### 3.2 類型檢查（Typecheck）
```powershell
npm run typecheck
```
- **Exit Code**：`0`（TypeScript 編譯無錯誤）。

### 3.3 建置驗證（Build）
```powershell
npm run build
```
- **Exit Code**：`0`（`dist/` 輸出正常）。

---

## 4. 依據 AGENTS.md §20 規定之回報格式

### 1. 修改檔案
- 產品程式碼：未修改。
- 歷史文件：未修改。
- 測試檔案（由 Grok 修改，AGY 獨立複驗）：
  - `tests/frontend/phase-313-deployment-plan-dry-run-checkpoint.test.ts`
  - `tests/frontend/phase-316a-deployment-operator-input-discovery-checkpoint.test.ts`
  - `tests/frontend/phase-316b-node-staging-cutover-planning-checkpoint.test.ts`
- 驗證報告（AGY 獨占）：
  - `docs/launch-f12-validation.md`

### 2. 新增或修改資料表
- **無**。

### 3. 新增或修改 API
- **無**。

### 4. 隱私與完整性檢查
- 移除脆弱檔案計數等值斷言，並強化為基線必要檔案存在檢驗；安全與隱私防護條款 100% 保留。

### 5. 日誌／metrics／APM／錯誤 payload 自查
```text
I verified that no new logs, metrics, error payloads, APM traces, debug payloads, or analytics records capture option_id or link an option choice with a user, session, device, request, or traceable identifier.
```

### 6. 執行的測試或驗證
- `npx vitest run` 4 個相關測試檔案（13/13 passed，Exit 0）。
- `npm run typecheck`（Exit 0）。
- `npm run build`（Exit 0）。

### 7. 剩餘風險或待辦事項（TODOs）
- F12 驗證已達成 `PASS_VERIFIED`。
- PG-VERIFY 發現之 `admin-audit-http.pg.test.ts` 雙審測試補齊待 Grok 處理。

### 8. 是否執行 commit／push
- **否**。完全未執行 `commit`、未執行 `push`、未執行 `deploy`。
