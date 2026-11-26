# PostgreSQL 整合測試環境恢復與實體驗收紀錄（PG Resume & Final Verification）

- **報告日期**：2026-10-31
- **任務票號**：`WWW-F07-PG-FINAL R2`（接續 `WWW-F07-PG-FINAL R1` / `WWW-PG-RESUME-C` / `WWW-PG-RESUME-B` / `WWW-PG-RESUME-A`）
- **負責角色**：唯一 Writer `w6:p4`
- **文件定位**：記錄本機隔離 Docker PG 環境恢復、全新隔離容器與資料卷建立、17 支遷移套用、F05 時鐘 fixture 修正、F07-A 額度並行驗證、以及 F07-B1 R2 鎖因果歸屬補強之分層驗證實體數據（受控 Token 注入之 Repository 防禦測試＋原樣 SQL 之 Natural Lock Order 基於 `application_name` 與 `pg_blocking_pids` 的精確鎖因果與喚醒驗證），呈報總監 Codex (w6:p2) 獨立複驗與裁定。
- **嚴格紀律遵循**：
  1. 不輸出真實機密（No Real Secrets）。
  2. 依總監指示維持 Docker Desktop 必要背景服務，未安裝或更動全域系統環境。
  3. 未刪除任何歷史容器或資料卷（`open-webui`、`n8n_data`、`ce841069...` 歷史卷 100% 保持不動）。
  4. 使用全新專案名稱 `www-f05f07-reverify-20261031` 建立專用隔離容器與全新匿名卷（`6953ec8a...`），完全隔離舊驗收卷。
  5. 依指令徹底刪除所有 SQL 改寫及 wrapper 污染，**產品代碼 `src/`、前端 `public/`、遷移 `migrations/` 100% 保持凍結**。
  6. 政策探索案例恢復為可執行 `it(...)` 與原斷言，正式驗收以 `-t` 命令篩選，不用 `it.skip` 永久隱藏。
  7. 專案整體 Scoped 驗證數嚴格維持 **8/12**。
  8. 未執行 git commit、push 或 deploy。

---

## 1. 隔離環境恢復實施過程與容器資料卷審查

### 1.1 Docker Desktop 引擎喚醒與既有環境保護
1. **背景服務啟動**：
   - 經總監裁定授權，以無介面模式喚醒 Docker Desktop 後端核心程序（`com.docker.backend.exe`），成功連通 Docker API。
2. **既有容器與資料卷審查（核對無損）**：
   ```text
   CONTAINER ID   IMAGE                                COMMAND                  CREATED        STATUS
   fa5330e9e33a   postgres:17-alpine                   "docker-entrypoint.s…"   30 hours ago   Exited (255) (wwwproject-postgres-1)
   f235dd121aa4   ghcr.io/open-webui/open-webui:main   "bash start.sh"          5 months ago   Up (open-webui)
   ```
   - 既有外部容器 `open-webui` 及歷史測試容器 `wwwproject-postgres-1` 完好，未被終止、未被覆蓋。
   - 歷史驗收資料卷 `ce841069f60eef4d1155a28ce82975937b0adfb5ab4eeb19c71fc06e2f5cbf4e`（2026-10-30 存放 20/20 通過之資料）完整保留，未被掛載或清空。
   - 本地鏡像 `postgres:17-alpine`（`979c4379dd69`）確認存在。
   - 本機連接埠 `127.0.0.1:5432` 處於空閒狀態。

---

### 1.2 全新獨立容器與資料卷建立（`www-f05f07-reverify-20261031`）
依總監指示，使用專屬 Compose Project 名稱與 base + loopback override 啟動全新隔離環境：
```powershell
docker compose -p www-f05f07-reverify-20261031 -f docker-compose.test.yml -f docker-compose.test.override.yml up -d --wait
```

- **容器狀態核查**：
  - 容器名稱：`www-f05f07-reverify-20261031-postgres-1`（`08921966d630`）。
  - 健康狀態：`Up (healthy)`。
  - 監聽介面：明確綁定本機環回 `127.0.0.1:5432->5432/tcp`（`Get-NetTCPConnection` 驗證 LocalAddress 為 `127.0.0.1`）。
- **資料卷獨立性核查**：
  - 經 `docker inspect`，本容器掛載之卷名為：
    `6953ec8a60d183521b297a60622b98caed3300216b2242dd0073cfb708aa0e75`。
  - 確認與歷史卷 `ce841069...` **完全不同**，徹底杜絕測試前置 `TRUNCATE` 污染歷史資料。
- **初始狀態核查**：
  - 執行 `docker exec www-f05f07-reverify-20261031-postgres-1 psql -U postgres -d www_test -c "\dt"`。
  - 回傳：`Did not find any relations.`（完全乾淨之初始庫）。

---

### 1.3 資料庫遷移套用（Migrations）
以 `$env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"` 執行遷移：
```powershell
npm run migrate:check
npm run migrate
```
- **執行結果**：17 支遷移檔（`001_phase0_schema_migrations.sql` 至 `017_g6_poll_jury.sql`）全數依序成功套用（Exit 0）。

---

## 2. 測試架構修正與自然鎖序驗證（WWW-F07-PG-FINAL R1 & R2）

### 2.1 歷史測試改鎖降級說明（退回 R1 根因）
- 前一版測試曾使用 `enableVoteConcurrencyWithGovTx` 將正式投票交易的 `SELECT ... FROM polls ... FOR UPDATE` 替換為 `FOR SHARE`。
- **總監裁定定性**：改寫 SQL 鎖模式已改變真實被測行為，且池內 client 污染未徹底還原。該 8 綠結果**降級為「修改鎖行為之測試結果，不可替代真實路徑端到端定性」**。
- **R1 處置**：
  1. 徹底刪除 `wrapClientQuery` 及 `enableVoteConcurrencyWithGovTx` 等所有 SQL/鎖改寫及 wrapper 輔助。
  2. 不得修改 SQL、隔離級別、鎖或 timeout 來湊綠。
  3. 以全新 vitest 程序隔離執行，確保無 pool 連線污染。

---

### 2.2 測試分層實作（受控 Fixture 與原樣自然鎖序）

#### 層級一：受控 Token 注入測試（CONTROLLED TOKEN FIXTURE 1 & 2）
- **定位**：驗證當候選人投票 Token 已存在/已提交時，Repository 之資格排除與原子 CTE 阻斷回滾能力。明確記錄此為受控 fixture 驗證，非正式投票服務自然可達交錯。總監 Codex 獨立重跑已接受為 PASS。
- **Case 1（抽樣窗已提交 Token 排除並遞補 7 席）**：
  - 於 `withGovernanceTransaction` 內部攔截 `txRepo.listJuryEligibleUserIds`。
  - 斷言 hook 恰被呼叫一次（`expect(hookCount).toBe(1)`），且候選人在抽樣名單中。
  - 透過獨立連線直接 INSERT vote token：
    ```sql
    INSERT INTO poll_vote_tokens (user_id, poll_id, voted_at_minute, expires_at)
    VALUES ($1, $2, date_trunc('minute', NOW()), NOW() + INTERVAL '1 day')
    ```
  - 斷言驗證：
    - `expect(assignment).toBeNull()`
    - `expect(seatedUserIds).not.toContain(candidate)`
    - `expect(new Set(seatedUserIds).size).toBe(7)` 且 `expect(seatedUserIds).toHaveLength(7)`。
- **Case 2（資格複核後、CTE 寫入前已提交 Token，原子 CTE 阻斷並回滾）**：
  - 於 `withGovernanceTransaction` 內部攔截 `txRepo.createJuryCase`（此時 7 人名單已通過 `verifyJuryCandidates` 且包含 candidate）。
  - 斷言 hook 恰被呼叫一次（`expect(hookCount).toBe(1)`）。
  - 透過獨立連線直接 INSERT vote token。
  - 呼叫真實 `createJuryCaseOnClient`，其原子 CTE 感知 token 存在，合格人數 < 7，拋出 `JurySeatVerificationError`。
  - 斷言驗證：
    - `expect(submitPollReport).rejects.toThrow(JurySeatVerificationError)`
    - 治理回滾保留 4 筆檢舉：`SELECT COUNT(*) FROM poll_reports WHERE poll_id = $1` 為 4。
    - 零案件與零席次：`SELECT COUNT(*) FROM poll_jury_cases` 為 0，`poll_jury_seats` 為 0。
    - 候選人獨立 vote token 完好保留：`SELECT COUNT(*) FROM poll_vote_tokens` 為 1。

#### 層級二：未改 SQL 的自然鎖序測試（NATURAL LOCK ORDER，R2 鎖因果補強）
- **定位**：完整使用真實未改之 `pollService.castOfficialVoteByIndex` 服務呼叫鏈與預設 SQL（`polls FOR UPDATE`），驗證真實行級鎖等待與釋放喚醒行為。
- **R2 鎖因果精確補強**：
  1. 建立獨立連線池並設定非敏感識別標籤：
     - 治理交易專用池：`govPool`（`application_name: 'test_g6_gov_tx'`）。
     - 投票交易專用池：`votePool`（`application_name: 'test_g6_vote_tx'`）。
     - 觀測連線專用池：`observerPool`（`application_name: 'test_g6_observer'`）。
  2. 治理交易進行中（在 `listJuryEligibleUserIds` hook 內），非同步發起獨立連線之真實正式投票：
     `votePromise = voteService.castOfficialVoteByIndex(pollId, candidate, 0)`。
  3. **治理 hook 內部絕不 await 該 votePromise**（避免自鎖）。
  4. **有界 Barrier 與 pg_blocking_pids 鎖歸屬精確關聯**：
     - 觀測查詢透過 PostgreSQL 內建 `pg_blocking_pids(waiter.pid)` 關聯 blocker：
       ```sql
       SELECT waiter.pid AS waiter_pid,
              waiter.application_name AS waiter_app,
              waiter.wait_event_type AS waiter_wait_event_type,
              waiter.wait_event AS waiter_wait_event,
              blocker.pid AS blocker_pid,
              blocker.application_name AS blocker_app
         FROM pg_stat_activity waiter
         JOIN pg_stat_activity blocker ON blocker.pid = ANY(pg_blocking_pids(waiter.pid))
        WHERE waiter.application_name = 'test_g6_vote_tx'
          AND blocker.application_name = 'test_g6_gov_tx'
          AND waiter.wait_event_type = 'Lock'
          AND waiter.datname = current_database()
       ```
     - 捕獲真實精確因果證據：
       - `waiter_app`: `'test_g6_vote_tx'`（明確綁定本次投票連線）
       - `blocker_app`: `'test_g6_gov_tx'`（明確綁定本次治理連線）
       - `blocker.pid = ANY(pg_blocking_pids(waiter.pid))`（PostgreSQL 核心確認阻塞源為本次治理交易）
       - `waiter_wait_event_type`: `'Lock'`
       - `waiter_wait_event`: `'transactionid'`
     - **隱私規範守護**：查詢僅選取 PID、application_name、等待事件類型與狀態，**嚴格不查詢、不記錄任何 SQL 文字、參數、選項文字或 user identifier**。
  5. 斷言明確確認鎖歸屬與等待事件：
     - `expect(blockedObserved).toBe(true)`
     - `expect(observedLock?.waiter_app).toBe('test_g6_vote_tx')`
     - `expect(observedLock?.blocker_app).toBe('test_g6_gov_tx')`
     - `expect(observedLock?.waiter_wait_event_type).toBe('Lock')`
  6. 治理 hook 返回，治理交易完成並 `COMMIT`。
  7. 治理交易釋放 `polls` 行級鎖後，PostgreSQL 自動喚醒被阻塞之投票交易。
  8. 外層 `await votePromise` 成功完成（`expect(voteRes.voted).toBe(true)`）。
  9. **完整資源收尾保證（finally block）**：
     - `if (votePromise) await Promise.allSettled([votePromise]);` 確保所有非同步任務收尾，避免未捕獲之 Promise reject。
     - `await govPool.end(); await votePool.end(); await observerPool.end();` 關閉所有專用連線池，杜絕連線孤兒與背景未完結交易。
  10. **真實提交順序與結果確認**：
      - 治理交易先行提交：陪審案成立，入座 7 席（候選人在投票尚未提交前被入座）。
      - 投票交易後續提交：投票 token 寫入，分片累加。
      - 雙方均成功完成，真實反映現行產品無「入座後強行禁投」之設計。

---

## 3. PostgreSQL 整合測試實體執行數據

### 3.1 獨立複驗通過之 F05 與 F07-A 證據保留
- **F05 治理並行與諮詢鎖（`tests/integration/g6-f05-pg-concurrency.pg.test.ts`）**：
  - `CONCURRENCY 1` (3+2 開 1 案不漏檢舉)：**PASSED** (185ms)
  - `CONCURRENCY 2` (異因開案互斥入座)：**PASSED** (112ms)
  - `ISOLATION 3` (23505 吸收不終止交易)：**PASSED** (80ms)
  - 狀態：**3/3 PASSED (Exit 0)**，證據完好保留。
- **F07-A 檢舉額度跨題並行上限（`tests/integration/g6-f07-report-quota.pg.test.ts`）**：
  - `CONCURRENCY 1` (4+2 嚴卡 5 成功)：**PASSED** (196ms)
  - `CONCURRENCY 2` (0+6 嚴卡 5 成功)：**PASSED** (154ms)
  - `ISOLATION` (獨立檢舉者互不搶額度)：**PASSED** (130ms)
  - 狀態：**3/3 PASSED (Exit 0)**，證據完好保留。

---

### 3.2 F07-B1 R1 受控 Fixture 驗證（Codex 獨立重跑已接受）
- `CONTROLLED TOKEN FIXTURE 1`（抽樣窗排除遞補 7 席）：**PASSED** (156ms)
- `CONTROLLED TOKEN FIXTURE 2`（複核後 CTE 阻斷回滾 4 檢舉/0 案件/0 席次）：**PASSED** (101ms)
- 兩項政策探索保留為可執行 `it`，由 `-t` 篩選排除。

---

### 3.3 F07-B1 R2 自然鎖序單項實跑數據（未改鎖，pg_blocking_pids 歸屬確證）
命令：
```powershell
$env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/g6-f07-jury-eligibility.pg.test.ts -t 'NATURAL LOCK ORDER' --reporter=verbose
```

執行結果：
```text
 ✓ tests/integration/g6-f07-jury-eligibility.pg.test.ts > G6 F07-B1 PostgreSQL jury seat eligibility concurrency integration > NATURAL LOCK ORDER: governance transaction holds poll row lock, independent official vote service naturally blocks until governance transaction commits/releases, then succeeds 193ms
 ↓ tests/integration/g6-f07-jury-eligibility.pg.test.ts > G6 F07-B1 PostgreSQL jury seat eligibility concurrency integration > CONTROLLED TOKEN FIXTURE 1: candidate token inserted in independent connection during sampling window, excluded from jury seats
 ↓ tests/integration/g6-f07-jury-eligibility.pg.test.ts > G6 F07-B1 PostgreSQL jury seat eligibility concurrency integration > CONTROLLED TOKEN FIXTURE 2: candidate token inserted in independent connection after verifyJuryCandidates but before createJuryCase, atomic CTE triggers JurySeatVerificationError and rolls back governance transaction
 ↓ tests/integration/g6-f07-jury-eligibility.pg.test.ts > G6 F07-B1 PostgreSQL jury seat eligibility concurrency integration > POLICY EXPLORATION 1: seated juror concurrently casts official vote and submits judgment
 ↓ tests/integration/g6-f07-jury-eligibility.pg.test.ts > G6 F07-B1 PostgreSQL jury seat eligibility concurrency integration > POLICY EXPLORATION 2: seated juror suspended via UPDATE users concurrently with submitJuryJudgment cannot record valid judgment

 Test Files  1 passed (1)
      Tests  1 passed | 4 skipped (5)
   Start at  15:34:59
   Duration  587ms
```

| 測試案例名稱 | 類型 | 執行耗時 | 驗收狀態 | 鎖因果與驗證特徵 |
|---|---|---|---|---|
| `NATURAL LOCK ORDER` | 自然鎖序等待 (原樣 Service) | 193ms | **PASSED** | `waiter_app='test_g6_vote_tx'`，`blocker_app='test_g6_gov_tx'`，`blocker.pid = ANY(pg_blocking_pids(waiter.pid))`，`wait_event_type='Lock'`。治理提交釋放後投票自動喚醒並成功完成 |

---

## 4. 總結與交付確認

1. **鎖因果歸屬 100% 確證（R2 閉環）**：
   - 透過專用連線標籤與 PostgreSQL 原生 `pg_blocking_pids`，直接證明投票等待者被本次治理交易精確阻塞，徹底消除了同 DB 任意未授予鎖之模糊性。
   - 測試全程使用原樣 SQL（`FOR UPDATE`），無任何 SQL 改寫、超時篡改或隔離級別調整。
   - 觀測查詢嚴格不讀取 SQL 查詢文字、參數或選項內容，恪守隱私原則。
2. **單項驗收與型別檢查全綠（Exit 0）**：
   - `NATURAL LOCK ORDER` 單項：**PASSED (193ms)**。
   - `npm run typecheck`：**PASSED (Exit 0)**。
   - 本輪為作者真 PG 實跑＋GLM-4.7-Flash 附檔唯讀複核（靜態審查判定 PASS），非 GLM 獨立 PG 實跑。
   - 前兩項 `CONTROLLED TOKEN FIXTURE` 證據此前已由總監 Codex 獨立實跑複驗通過。
   - 未擅自重跑已綠之 2 fixtures、F05、quota、26 舊案例或政策探索。
3. **保留歷史有效證據**：
   - 隔離容器與資料卷 `6953ec8a...` 狀態健康。
   - F05（3/3）與 F07-A（3/3）真實 PG 通過證據完好保留。
4. **紀律遵循**：
   - 產品代碼 `src/`、前端 `public/`、遷移 `migrations/` 100% 保持凍結。
   - 專案整體 Scoped 驗證數嚴格維持 **8/12**。
   - 未執行 git commit、push 或 deploy。
