# OpenCode V2 指定 Go 模型後問答逾時

## Context

LLMWiki API 用自養的 OpenCode v2.5.1 建立短期 session，送出問題後輪詢助理訊息。`ASK_MODEL` 是部署端設定，採用 `provider/model` 格式。

## Problem

建立 session 和提交 prompt 都可能回 HTTP 200，但模型選擇會在執行階段失敗。這次 API 容器的 `ASK_MODEL` 與 `.env` 不一致，執行中的值多了一段模型名稱；後端也把完整的 `provider/model` 塞進 `model.id`，造成日誌出現 `Model unavailable: opencode/opencode/gpt-6-lunagpt-6-luna`。前端最後只看到 nginx 的 `504 Gateway Time-out`。

## Solution

1. 在 `.env` 設定 `ASK_MODEL=opencode-go/gpt-6-luna`；Go 模型使用 `opencode-go/` 前綴。
2. 建立 session 時把設定轉成 `model: {"providerID":"opencode-go","id":"gpt-6-luna"}`。`id` 不含 provider，且不需另送 `modelID`。
3. 執行 `docker compose up -d --build --no-deps llmwiki-api`；用 `docker compose exec -T llmwiki-api printenv ASK_MODEL` 核對執行中的設定，再經 Web 的 `/api/ask` 驗證。

## Why It Works

OpenCode V2 的 `Model.Ref` 分別儲存 provider 與模型 ID。LLMWiki 只拆第一個 `/`，其後完整保留為模型 ID；OpenCode 解析模型時就不會再加出第二個 provider 前綴。

## Side Effects / Tradeoffs

- 模型列表或提交 prompt 回 200 不代表推論成功。若仍逾時，先查同次 OpenCode 伺服器日誌及助理訊息，再查供應商權限、額度或代理逾時。
- 這次修正模型選擇，不改輪詢完成條件、代理逾時或回答長度。

## Evidence

- 同一自養容器使用 `opencode-go/gpt-6-luna` 和合成測試問題，約 2 秒收到助理訊息；訊息的模型資訊確認 `providerID` 為 `opencode-go`、`id` 為 `gpt-6-luna`。
- `bun test apps/api/src/index.test.ts`：16 項通過；回歸測試直接比對 session 建立的 JSON。
- 重建後，經 Web `/api/ask` 問「知識庫有哪些內容？」約 2 秒回 HTTP 200，附本 repo 的 4 個來源。

## Related Files

- `apps/api/src/lib.ts`：`toModelRef()` 與 `askAi()`
- `apps/api/src/index.test.ts`：session 建立請求的回歸測試
- `.env.example`、`docker-compose.yml`：模型設定與容器注入
- [OpenCode Go 官方文件](https://opencode.ai/docs/console/go)

## Tags

- opencode-v2
- opencode-go
- model-ref
- timeout
