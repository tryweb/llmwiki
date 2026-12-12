# llmwiki

Web 查詢 AI-EngKit 內指定專案的 `docs/knowledge`。底層 AI-EngKit,採
Domain Compose Overlay 方式建構 (單一 overlay 只擴充 `ai-dev`)。

## 架構 (ep-design 參考拓撲)

Browser → `llmwiki-web` (:8090, 同源 `/api/*` 反代) → `llmwiki-api`
(無對外埠,走 `llmwiki_interop` 網路) → `KNOWLEDGE_ROOT`。
AI 問答由 API 呼叫獨立的 `llmwiki-llm` OpenCode 服務
(`http://llmwiki-llm:4095`，未發佈 host port)，瀏覽器不直接連接該服務。

> 詳細架構見 `docs/knowledge/architecture/llmwiki-overview.md`。

## 快速開始

```bash
docker network create llmwiki_interop   # 只需一次
cp extensions/llmwiki.yml /opt/ai-engkit/extensions/llmwiki.yml
# AI-EngKit .env.v2 加: AI_ENGKIT_COMPOSE_OVERLAY=llmwiki.yml
cp .env.example .env   # 預設讀本 repo 的 docs/knowledge
# 依 .env.example 說明設定 LLM_PASSWORD、provider key 與所需模型；
# 憑證只放 .env，不要提交至 Git。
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
- `POST /api/ask {question}` → 檢索知識庫，無命中時以檔案開頭作為備援；
  `askAi` 建立 OpenCode session、送出 `{text: prompt}`、輪詢回答，
  最後盡力刪除 session；回傳 `{answer,sources:[{path,snippet}]}`。
  無效輸入回 400，LLM 呼叫失敗回 502；來源與回答仍需由使用者核對。

## 驗證

```bash
bun test apps/api/src/index.test.ts
docker compose config --quiet
```

## 後續

- 驗證各組知識庫來源、隔離與併發問答，確認課堂部署方式
- 部署 verifier 自動化、升級/重建後 `ai-dev` 仍在 `llmwiki_interop` 可解析
- 多專案白名單切換
