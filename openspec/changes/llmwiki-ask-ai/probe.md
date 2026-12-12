# 探測報告（2026-12-12，本開發容器實測）

## Overlay 落地狀態
- `/opt/ai-engkit/extensions/` 不存在 → overlay 未安裝。
- `ai-dev` 即容器 `ai-engkit-v2`，位於 `v2_default`（172.18.0.2）；
  llmwiki 容器位於 `llmwiki_interop`， mutually 不可達。

## 連通性（由 llmwiki-api 容器內實測）
- `http://ai-dev:4095/api/agent` → `ENOTFOUND`（DNS 無此名）。
- `http://172.18.0.2:4095/api/agent` → timeout（跨 bridge 隔離）。
- 結論：llmwiki 側現在連不到任何 OpenCode，`/api/ask` stub 也不發請求，
  兩者一致，無暗樁。

## ai-dev 內 OpenCode 實態（`docker exec ai-engkit-v2` 實測）
- 行程：`opencode serve --hostname 127.0.0.1 --port 41687`（非 4095）。
- `127.0.0.1:4095` → ECONNREFUSED（本環境 4095 根本沒在聽）。
- `127.0.0.1:41687/api/agent` 無認證 → 401 UnauthorizedError；
  `Basic opencode:devonly` → 200，首個 agent 為 `sisyphus`(`gpt-6-luna`)。
- `OPENCHAMBER_OPENCODE_HOSTNAME/PORT` 在 ai-dev runtime 未設定；
  該機制在 ai-engkit 測試中有支援（`test-overlay-runtime.sh`、
  `compose-overlay.integration.test.ts`），只是本環境沒啟用。

## 同網段對照實驗（ai-engkit-admin-v2，同屬 v2_default）
- `ai-dev` 可解析 → 172.18.0.2；`http://172.18.0.2:3000/` → 200（同網互通正常）。
- `http://172.18.0.2:41687/api/agent` → 連線失敗（000/exit 7）。
- 證明：loopback 綁定的 41687 從任何其他容器都碰不到；
  「直接共用現有 ai-dev」仍須重啟 ai-dev 改綁定位址，overlay 即為此事的
  升級安全通道，而非額外複雜度。

## 對設計的影響（→ proposal 已同步修正）
1. 不可寫死 4095：`AI_ENGKIT_OPENCODE_URL` 預設改「overlay 注入的實際位址」，
   本環境探得應為 `http://ai-dev:41687`（待 overlay 掛載後再驗）。
2. 前置條件：`/opt/ai-engkit/extensions/llmwiki.yml`＋`.env.v2` overlay
   先行，否則 tasks 第 1 項探針無從做起。
3. 認證已確認：Basic `opencode:${OPENCODE_SERVER_PASSWORD}`，401/200 行為
   與 trial SHIM-SPEC 一致；`devonly` 僅為本環境值，課堂站點各站獨立密碼。
