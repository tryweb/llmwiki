# llmwiki 整體架構

## Context
llmwiki 是「web 查詢 AI-EngKit 內指定專案知識庫(`docs/knowledge`)」的
domain 專案。底層是 AI-EngKit(V2 線),依
`DOMAIN_COMPOSE_OVERLAY` 方式建構:AI-EngKit 擁有上游 base Compose,
domain 只擁有**單一 overlay** 擴充 `ai-dev`,升級/重啟/DB 維護重建時
`ai-dev` 自動回到 overlay 宣告的 networks/volumes 上。

## 全景

```
Browser
  │ :8090 (host 唯一對外埠)
  ▼
llmwiki-web (nginx, 自建 image)
  │ /api/* 反代 → http://llmwiki-api:8081
  │ /* 靜態單頁 (apps/web/index.html)
  ▼
llmwiki-api (bun, 自建 image) ──唯一能連 ai-dev 的呼叫方
  │ GET /healthz /api/tree /api/search?q= /api/file?path=
  │ POST /api/ask (MVP:回檢索片段;後續接 ai-dev session 做總結)
  ├─► KNOWLEDGE_ROOT 唯讀掛載 (預設 /knowledge)
  │     └─ DooD 下 host bind 可能為空 → fallback /seed-knowledge
  │        (建置期烘入的本 repo docs/knowledge 快照)
  └─► http://ai-dev:4095 (managed OpenCode API, 經 llmwiki_interop)
        └─ 瀏覽器永不直連 ai-dev

AI-EngKit 側 (domain 不擁有、只銜接)
  extensions/llmwiki.yml → /opt/ai-engkit/extensions/llmwiki.yml
  .env.v2: AI_ENGKIT_COMPOSE_OVERLAY=llmwiki.yml
  overlay 只擴充 ai-dev: environment + llmwiki_interop + labels
```

## 網路與埠

| 服務 | 對外 | 內網 | 說明 |
|---|---|---|---|
| llmwiki-web | `8090→80` (唯一) | `llmwiki_interop` | nginx:靜態頁 + `/api/*` 反代 |
| llmwiki-api | 無 | `llmwiki_interop` | bun:8081,只被 web 反代 |
| ai-dev | 無(治具) | `llmwiki_interop` + 原網 | overlay 接入後 worker 以 `http://ai-dev:4095` 連回 |

`llmwiki_interop` 為 external network,由 domain 專案擁有
(`docker network create llmwiki_interop`,只需一次)。

## Overlay 合規面 (DOMAIN_COMPOSE_OVERLAY)

- 允許: `environment`、`networks`、具名 `volumes`、`labels`、
  `healthcheck` + 頂層 `networks`/`volumes` 宣告。
- 禁止: `image`、`ports`、特權/安全欄位、host bind(含 docker.sock)、
  動 `ai-admin` 或其他服務、納入 worker 服務。
- 本專案 overlay 僅含 `OPENCHAMBER_OPENCODE_HOSTNAME/PORT`、
  `llmwiki_interop`、`com.example.owner` label → 合規。

## 資料流 (讀路徑)

1. `GET /api/tree`:遞迴列出 ROOT 下 `.md` (相對路徑)。
2. `GET /api/search?q=`:前 500 檔全文 substring,取前 20 筆 + 關鍵字
   前後文 snippet。
3. `GET /api/file?path=`:取全文;擋 `..`、絕對路徑、脫離 ROOT。
4. `POST /api/ask`:domain capability 入口,MVP 回傳檢索片段;
   正式接法 = server 端映射到 approved skill/agent/model tuple,
   以 `opencode` 使用者身份呼叫 ai-dev(參考 ep-design review 整合)。

## 檔案對照

| 檔案 | 角色 |
|---|---|
| `extensions/llmwiki.yml` | 單一 overlay(給 AI-EngKit 側) |
| `docker-compose.yml` | domain worker 專案(api+web,皆自建 image,無 host bind 程式碼) |
| `apps/api/src/index.ts` | API 本體(含 seed fallback、CORS、路徑防護) |
| `apps/web/index.html` + `nginx.conf` + `Dockerfile` | 單頁前端 + 同源反代 |
| `.env.example` | `LLMWIKI_WEB_PORT`、`KNOWLEDGE_HOST_PATH` |
| `scripts/verify.sh` | overlay allowlist + api 健康檢查 |
| `openspec/changes/llmwiki-mvp/proposal.md` | MVP 提案 |

## DooD 注意事項

本開發容器是 Docker-out-of-Docker: `docker` 操作的是 host daemon。
`volumes` 的 host 路徑由 daemon 解析,新建檔案 bind 可能在 host 不存在
(此前 nginx.conf 掛載失敗即此因) → **程式碼一律烘入 image**,
只有知識庫走 bind(+ seed fallback 兜底)。
同理容器內 `localhost` 連不到 sibling 容器,驗證走 bridge gateway。

## 後續

- `/api/ask` 真接 ai-dev(opencode 使用者認證 + capability 元組)。
- 部署 verifier 自動化;升級/重建後確認 `ai-dev` 仍在
  `llmwiki_interop` 可解析。
- 多專案白名單切換 (`KNOWLEDGE_ROOT` 白名單)。
