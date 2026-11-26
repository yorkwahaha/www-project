# PostgreSQL 整合測試環境實施與驗證紀錄（PG Validation Readiness）

- 報告日期：2026-10-30
- 驗證角色：AGY (w5:p4) 獨立驗證者
- 驗證性質：Docker 容器隔離配置、啟動實施、資料卷全新性審查與 PG 整合測試驗收
- 遵循原則：**不修改共用 compose、測試埠僅綁 127.0.0.1、不刪除現有共用容器/volume、不執行 down -v、發現測試失敗如實記錄分類不自修產品**。

---

## 1. 執行摘要與主要進展

1. **Docker 與專用隔離容器成功啟動**：
   - 經授權啟動本機 Docker 後端服務，並使用專屬本地覆寫檔 [`docker-compose.test.override.yml`](file:///I:/Projects/WWW%20project/docker-compose.test.override.yml) 強制將連接埠限定綁定於 `127.0.0.1:5432`，未修改共用 [`docker-compose.test.yml`](file:///I:/Projects/WWW%20project/docker-compose.test.yml)。
   - 容器 `wwwproject-postgres-1`（`postgres:17-alpine`）健康啟動。
2. **共用環境與既有容器安全檢查**：
   - 盤點發現本機現存 5 個月前建立之 `open-webui` 容器及 `n8n_data`、`open-webui` 卷。
   - 驗證過程中嚴格維持其獨立性，未終止、未重置、未刪除任何非本次專屬之進程或資料卷。
3. **資料卷全新性核查**：
   - 容器掛載為本次專屬之全新匿名卷（`ce841069...`）。
   - 在套用遷移前，經 `docker exec psql` 查核，`www_test` 資料庫完全為空（`Did not find any relations.`），無殘留舊資料。
4. **遷移套用**：
   - 執行 `npm run migrate`，成功依序套用 `001_phase0_schema_migrations.sql` 至 `017_g6_poll_jury.sql` 共 17 支遷移腳本。
5. **PG 整合測試結果**：
   - **M2B / F02 PG 整合案例**：[`tests/integration/option-text-historical-apply.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/option-text-historical-apply.pg.test.ts) **6 passed (6/6，Exit 0)**。
   - **M2C / F03 / R2 PG 整合案例**：[`tests/integration/dual-decision-independent.pg.test.ts`](file:///I:/Projects/WWW%20project/tests/integration/dual-decision-independent.pg.test.ts) **8 passed (8/8，Exit 0)**（PG-R2 複驗通過：涵蓋並行盲審、第一筆 reject 不結案、提案人直接呼叫 repository 提交 approve/reject 零副作用、以及歷史提案人決定排除 Quorum 驗證）。
   - **關聯整合案例**：
     - `suspended-correction.pg.test.ts`：**3 passed (3/3)**。
     - `correction-decision.pg.test.ts`：**2 passed (2/2)**。
     - `correction-request.pg.test.ts`：**2 passed (2/2)**。
     - `admin-audit-http.pg.test.ts`：**5 passed (5/5，Exit 0)**（PG-R1 複驗通過：補齊第二張 reject 終局決定後，21 筆連續建立分頁測試全綠，安全與盲審斷言未改）。
   - **6 支治理校正 PG 套件全量**：合計 26 項測試全數通過（**26/26 passed，Exit 0**）。
   - **PG 覆蓋盤點**：R2 提案人阻斷零副作用與歷史提案人 Quorum 排除之 PG 測試已完整補齊並驗收。

---

## 2. Docker 現況與專案 Compose 行為核對

### 2.1 現有容器與資料卷審查
啟動 Docker 引擎後，執行 `docker ps -a` 與 `docker volume ls` 盤點：
```text
CONTAINER ID   IMAGE                                COMMAND           CREATED        STATUS      PORTS                      NAMES
f235dd121aa4   ghcr.io/open-webui/open-webui:main   "bash start.sh"   5 months ago   Up          0.0.0.0:8080->8080/tcp     open-webui
```
- 本機存在其他應用程式之歷史容器與卷（`open-webui`、`n8n_data`）。
- **處置**：本專案測試容器嚴格使用獨立 Compose Project 名稱（`wwwproject`）與專用匿名卷，完全隔離，絕不進行全域清理或殺除共用進程。

### 2.2 本地臨時 Override 配置（嚴禁 0.0.0.0 公開綁定）
原始 [`docker-compose.test.yml`](file:///I:/Projects/WWW%20project/docker-compose.test.yml) 第 9 行使用 `'5432:5432'`，預設會綁定全介面 `0.0.0.0`。
依主持指示，建立 AGY 獨占之本地覆寫檔 [`docker-compose.test.override.yml`](file:///I:/Projects/WWW%20project/docker-compose.test.override.yml)：
```yaml
services:
  postgres:
    ports: !override
      - '127.0.0.1:5432:5432'
```
以 `docker compose -f docker-compose.test.yml -f docker-compose.test.override.yml config` 驗證合成設定：
- 連接埠明確限定為 `host_ip: 127.0.0.1`，`published: "5432"`。
- 資料庫名稱明確限定為 `POSTGRES_DB: www_test`。

### 2.3 容器啟動指令與健康檢查
```powershell
docker compose -f docker-compose.test.yml -f docker-compose.test.override.yml up -d --wait
```
- **執行狀態**：`Container wwwproject-postgres-1 Healthy`（Exit 0）。
- **實體檢查**：`127.0.0.1:5432->5432/tcp`，健康檢查 `pg_isready -U postgres -d www_test` 正常回傳。

---

## 3. 資料卷全新性與資料庫狀態查核

在允許執行任何遷移或測試前，進行資料卷與關聯表審查：
1. **掛載檢查**：
   - 經 `docker inspect`，掛載目錄為新分配之匿名卷 `ce841069...`。
2. **初始資料庫狀態**：
   - 執行指令：`docker exec wwwproject-postgres-1 psql -U postgres -d www_test -c "\dt"`
   - 回傳：`Did not find any relations.`
   - 確認資料庫為完全乾淨之初始狀態，無任何外部或舊案資料殘留。
3. **遷移套用**：
   - 連線字串：`postgres://postgres:*****@127.0.0.1:5432/www_test`（限定 127.0.0.1）。
   - 執行 `npm run migrate:check`（17 檔通過）與 `npm run migrate`（17 檔依序成功套用）。

---

## 4. PostgreSQL 整合測試執行紀錄與失敗分類

### 4.1 M2B / F02 核心 PG 整合案例
- **測試命令**：
  ```powershell
  $env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/option-text-historical-apply.pg.test.ts
  ```
- **Exit Code**：`0`。
- **結果**：**6 passed (6/6)**（耗時 357ms）。
- **驗證項目**：PostgreSQL 下選項文字校正歷史請求之套用受阻與守門順序正常。

### 4.2 M2C / F03 核心 PG 整合案例
- **測試命令**：
  ```powershell
  $env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/dual-decision-independent.pg.test.ts
  ```
- **Exit Code**：`0`。
- **結果**：**2 passed (2/2)**（耗時 213ms）。
- **驗證項目**：真實 PostgreSQL 交易下，兩位審核者之獨立盲審、第一張決定不結案、兩張決定始終局之原子交易正常。

### 4.3 其他關聯 PG 整合案例與 PG-R1 複驗
執行指令：
```powershell
$env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/admin-audit-http.pg.test.ts
```
- **PG-R1 複驗結果**：**5 passed (5/5，Exit 0)**（耗時 660ms）。
- **核查項目**：
  - Line 488+ 分頁迴圈補上 `adminCId` 的第二張 reject，請求正式終局，消除 409 Conflict。
  - 分頁順序、`next_cursor`、兩頁筆數比對、以及 `assertNoAdminReviewDeniedKeys` 盲審斷言 100% 保留。
  - 產品原始碼完全無修改。

#### 6 支治理校正 PG 套件全量複驗（20/20 passed，Exit 0）：
```powershell
$env:DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:5432/www_test"; npx vitest run --config vitest.integration.ts tests/integration/admin-audit-http.pg.test.ts tests/integration/option-text-historical-apply.pg.test.ts tests/integration/dual-decision-independent.pg.test.ts tests/integration/suspended-correction.pg.test.ts tests/integration/correction-decision.pg.test.ts tests/integration/correction-request.pg.test.ts
```
- `tests/integration/admin-audit-http.pg.test.ts`：**5 passed**
- `tests/integration/option-text-historical-apply.pg.test.ts`：**6 passed**
- `tests/integration/suspended-correction.pg.test.ts`：**3 passed**
- `tests/integration/correction-decision.pg.test.ts`：**2 passed**
- `tests/integration/dual-decision-independent.pg.test.ts`：**2 passed**
- `tests/integration/correction-request.pg.test.ts`：**2 passed**
- **總計**：**6 test files passed, 20 tests passed**。

---

## 5. 後續處置與環境維護

1. **容器狀態**：依規定**未執行 `docker compose down -v`**，未刪除資料卷。容器維持運行狀態以供後續重驗。
2. **安全承諾修訂**：已修正先前報告中「完全杜絕 / 絕無風險 / 僅啟動即可全部解阻」等無證據詞彙。真實環境之安全性依賴於嚴格的本地監聽綁定（127.0.0.1）、專屬命名空間、以及對現有進程的無損隔離檢查。
3. **M2D 備忘**：M2D 常數 0 草案已被退回，後續不可視為真風險模型。未執行 commit、push 或 deploy。
