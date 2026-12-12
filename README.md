# llmwiki

Web 查詢 AI-EngKit 內指定專案的 `docs/knowledge`。底層 AI-EngKit,採
Domain Compose Overlay 方式建構 (單一 overlay 只擴充 `ai-dev`)。

## 架構 (ep-design 參考拓撲)

Browser → `llmwiki-web` (:8090, 同源 `/api/*` 反代) → `llmwiki-api`
(無對外埠,僅走 `llmwiki_interop` 內網)
→ 唯讀掛載的 `KNOWLEDGE_ROOT`。瀏覽器永不直連 `ai-dev`;只有 api/worker
經 `llmwiki_interop` external network 連 `http://ai-dev:4095`。

> 詳細架構見 `docs/knowledge/architecture/llmwiki-overview.md`。

## 快速開始

```bash
docker network create llmwiki_interop   # 只需一次
cp extensions/llmwiki.yml /opt/ai-engkit/extensions/llmwiki.yml
# AI-EngKit .env.v2 加: AI_ENGKIT_COMPOSE_OVERLAY=llmwiki.yml
cp .env.example .env   # 預設即讀本 repo 自身 docs/knowledge,不必改;
  # 要查別的專案才改 KNOWLEDGE_HOST_PATH(正式 host)或用腳本(本開發容器)
docker compose up -d --build
# 開 http://localhost:8090 (host 上;預設 web:8090,見 .env.example;api 無對外埠)
```

> 知識來源：`KNOWLEDGE_HOST_PATH` bind 由 **host 的 Docker daemon** 解析，
> 需填 host 看得到的絕對路徑。若 bind 為空(此開發容器屬 DooD 環境常見)，
> api 自動 fallback 到建置期烘入的 `/seed-knowledge`(本 repo `docs/knowledge`
> 快照)，服務不中斷；host 上正確掛載後即用正式目標專案內容。
>
> 在本開發容器切換專案(指定路徑即看該專案):
> ```bash
> ./scripts/use-knowledge.sh ./docs/knowledge
> ```

本地不經 docker 跑 api:

```bash
KNOWLEDGE_ROOT=./docs/knowledge PORT=8091 bun apps/api/src/index.ts
```

在這環境新增 knowledge 條目後，執行 `./scripts/use-knowledge.sh`
（預設即 `./docs/knowledge`）把新內容灌入 API 容器，存檔即查得到，
免重建。

## API

- `GET /healthz` → `{ok:true}`
- `GET /api/tree` → `{files:[...]}`
- `GET /api/search?q=` → `{results:[{path,snippet}]}` (上限 20 筆)
- `GET /api/file?path=` → `{path,content}` (`..`、絕對路徑 403)
- `POST /api/ask {question}` → 真問答：本組檢索→`askAi`（建 session→
  `{prompt:{text}}`→poll→刪）→`{answer,sources:[{path,snippet}]}`；
  壞輸入 400、llm 故障 502。測試 13 項全綠＋實機中文問答已驗證。

## 驗證

```bash
bun test apps/api/src/index.test.ts
docker compose config --quiet
```

## 後續

- `/api/ask` 真接 ai-dev (opencode user 認證 + capability 元組)
- 部署 verifier 自動化、升級/重建後 `ai-dev` 仍在 `llmwiki_interop` 可解析
- 多專案白名單切換
