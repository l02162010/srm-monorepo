# SRM Monorepo Demo

供應鏈系統的 monorepo：入口網站、採購、報價、競標、合約、內部平台，主線從採購單一路走到合約生效。
前端 Vue 3，後端 Hono（入口、採購、報價）與 Go（競標、合約），一個 repo 管理，11 個單元各自部署。

## 啟動

需要 Node 22.18 以上、pnpm 10、Go 1.26、Docker。

```sh
pnpm install
pnpm release --all     # 以容器執行整套系統 → http://localhost:8080
pnpm smoke             # 自動走完 採購單 → 報價 → 競標 → 決標 → 合約簽核
```

開發模式：`pnpm dev`，網址是 http://localhost:5173 。前端與 Hono 會熱更新，Go 改完要重啟。
開發模式與容器共用同一個資料庫（127.0.0.1:55432）。

## 結構

| 路徑 | 內容 |
|---|---|
| `apps/*` | 前端，每個都是獨立的 Vue 應用程式 |
| `services/*` | 後端，各自擁有一個資料庫 schema 與 migration |
| `contracts/*` | OpenAPI 契約，每個系統一份，TS 與 Go 型別都由此產生 |
| `packages/web-kit` | 前端共用：外框、樣式、登入狀態、API client |
| `packages/service-kit` | Hono 共用：驗證、資料庫、事件重送（outbox）、健康檢查 |
| `packages/go-kit` | Go 共用：驗證、資料庫、HTTP 錯誤格式、健康檢查 |
| `docs/` | 系統圖（SVG），README 與內部平台共用同一份 |
| `deploy/` | 閘道、compose、資料庫初始化 |

## 架構

![系統架構](docs/architecture.svg)

## 業務流程

![採購單到合約生效的業務流程](docs/business-flow.svg)

## 相依關係

![專案相依關係](docs/dependencies.svg)

## 獨立部署

![獨立部署流程](docs/release-flow.svg)

```sh
pnpm release bidding-api     # 只替換競標後端
pnpm release --affected      # 只替換受 git 變更影響的單元（需要先有 commit）
pnpm rollback bidding-api    # 退回上一版
```

新版健康檢查沒過時會自動退回上一版。讓各單元可以分開部署的設計：

- **版本各自管理**：每個單元有自己的 Dockerfile 與映像版本，compose 以 `--no-deps` 只替換一個容器。
- **資料庫不共用資料表**：每個服務有自己的角色與 schema，沒有權限讀別人的資料。
- **驗證不依賴入口在線**：入口以私鑰簽發登入 token，其他服務快取公鑰自行驗證。金鑰存在資料庫，入口重新部署不會讓人登出。
- **系統間的事件不會遺失**：報價結果、競標結果、決標都和業務資料寫在同一個交易（outbox），對方停機時會持續重試。
- **替換期間請求不失敗**：閘道會保留請求最多 15 秒並重試；競標畫面會自動重連。
- **導覽列由入口 API 提供**：新增系統時不必重建每個前端。

契約必須向後相容（先加欄位、後移除），因為前後端不會在同一瞬間更新。

## CI

兩套設定做同樣的檢查，並為每個受影響的部署單元各跑一個映像 job：

- **GitHub Actions**（`.github/workflows/ci.yml`）：只驗證映像建得起來，不推送。
- **GitLab CI**（`.gitlab-ci.yml`）：移到 GitLab 時使用，進到預設分支會把映像推送到 Container Registry。
  Runner 需要能執行 Docker-in-Docker（privileged），專案需要啟用 Container Registry。

## Demo 流程

同一個瀏覽器只能登入一個身分，建議採購和供應商各用一個視窗（其中一個開無痕）。

1. **採購人員**：建立採購單，邀請供應商報價。
2. **供應商**：在「報價」送出價格。這時採購只看得到誰報了，看不到金額。
3. **採購人員**：提前截止後比價，選「直接決標」，或以最低報價當起標價「送出競標」。
4. **供應商**：在「競標」即時出價；採購截標後，合約會自動產生。
5. **採購人員**：在「合約」確認條款並送審。
6. **採購主管**：在「內部平台」的審核台核准或退回。
7. **供應商**：簽署後合約生效。

展示獨立部署：停在入口的「部署狀態」頁，執行 `pnpm release bidding-api`，只有那一列的版本會變。
展示契約檢查：改 `contracts/bidding/openapi.yaml` 的一個欄位名稱，執行 `pnpm generate` 再執行 `pnpm typecheck --continue`，Go、Hono 與 Vue 會同時報錯。

新增一個服務時要改的地方：`scripts/units.mjs`、`deploy/` 的 compose、Caddyfile 與 init.sql，以及 `services/portal-api/src/catalog.ts`。

## 目前的限制

- 登入是選擇身分的 demo 模式（`DEMO_LOGIN`），正式環境要改接公司單一登入，並設定 `COOKIE_SECURE=true`。
- `deploy/` 裡的資料庫密碼只供本機使用，服務也只綁在 127.0.0.1。
- 服務間的內部端點靠網路隔離保護，沒有另外驗證。
- 每個單元只有一個執行個體，替換時會有數秒延遲；要完全無感需要多個執行個體輪替。
- 修改 `deploy/Caddyfile` 後要執行 `docker restart srm-gateway-1`。
