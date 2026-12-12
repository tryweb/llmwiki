# llmwiki MVP — Domain Compose Overlay 知識庫查詢

## Why
AI-EngKit 知識庫 (`docs/knowledge/`) 只能進容器/檔案系統查;需要一個 web 入口,
且不污染 AI-EngKit 升級路徑。

## What (MVP, 已實作)
- `extensions/llmwiki.yml`: 單一 overlay,只擴充 `ai-dev` (env + `llmwiki_interop` external network + labels),符合 DOMAIN_COMPOSE_OVERLAY 允許面。
- `docker-compose.yml`: domain-owned worker 專案 (`llmwiki-api` bun + `llmwiki-web` nginx),掛載同一 external network,透過 `http://ai-dev:4095` 連回 managed OpenCode API。
- `apps/api`: `/api/tree`、`/api/search?q=` (檔名+全文 substring,上限 20 筆)、`/api/file?path=` (禁 `..` 脫逃)、`/api/ask` (MVP 回傳檢索片段,後續接 ai-dev session 總結)。
- `apps/web`: 單頁搜尋 + 全文預覽。
- 驗證: bun 直跑 api 對 `ai-engkit/docs/knowledge` 查 `overlay` 命中 2 筆,`/healthz`、`tree` 正常。

## Deploy
```
docker network create llmwiki_interop   # 一次
cp extensions/llmwiki.yml /opt/ai-engkit/extensions/llmwiki.yml
# .env.v2: AI_ENGKIT_COMPOSE_OVERLAY=llmwiki.yml
KNOWLEDGE_HOST_PATH=/path/to/target/docs/knowledge docker compose up -d
```

## Next
- `/api/ask` 真接 ai-dev (opencode user auth + skill/agent/model 元組)。
- 部署後 verifier: overlay 驗證 + api health + ai-dev 在 `llmwiki_interop` 可解析。
- 多專案切換 (KNOWLEDGE_ROOT 白名單)。
