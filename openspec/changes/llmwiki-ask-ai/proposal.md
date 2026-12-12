# llmwiki-ask-ai — OpenCode AI 問答接線設計

## Why
講師預做 AI 問答基建（學生只做小功能）。需求：各組用自己知識庫做
AI 問答、答案附來源；同台多組共用 `ai-dev` 不得互讀；公開入口不得
拿到改檔／執行／操作容器的能力。

## 實際整合面（已驗證，非假設）
- 來源：`ai-engkit/trial/SHIM-SPEC.md` 全為 PROVEN-LIVE 實測
  （session 建／prompt `{text}`／message 取回／delete 清／experimental wait；
  bare 路徑回 SPA HTML 作 negative control）。
- 認證：`Authorization: Basic base64("opencode:${OPENCODE_SERVER_PASSWORD}")`；
  本環境實測無認證→401、有（`devonly`）→200（見 `probe.md`）。
  密碼由 domain 側持有，瀏覽器永不經手。
- ⚠️ 位址不可寫死 4095：本環境 ai-dev 內實際為
  `opencode serve --hostname 127.0.0.1 --port 41687`，4095 無監聽；
  `OPENCHAMBER_OPENCODE_*` 未設定。`AI_ENGKIT_OPENCODE_URL` 以 overlay
  注入的實際位址為準（本環境預期 `http://ai-dev:41687`，掛載後再驗）。
- 拓撲依據：`domain-app-review-integration.md`（capability 元組、
  worker 唯一呼叫方、唯讀知識、server 端映射）。

## 設計（回應 6 設計重點）
1. **設定與憑證分開**：`.env.example` 只放 `OPENCODE_URL`、
   `ASK_AGENT`、`ASK_MODEL`、`ASK_TIMEOUT_MS`、`MAX_CONTEXT_CHARS`；
   密碼欄只留佔位，實值進 gitignored `.env`（`OPENCODE_SERVER_PASSWORD`）。
2. **知識隔離不靠提示詞**：沿用現有檢索（只讀本組 `ROOT`）→ worker 把
   「問題＋命中片段（含相對路徑）」拼成 prompt 純文字送出。LLM 看到的
   只有 worker 放進 prompt 的東西；各組知識庫只活在 llmwiki 側，
   ai-dev 檔案系統上不存在，從源頭隔離。
3. **先檢索再交 AI**：沿用 `MAX_SCAN/20`；context 截斷上限；回傳
   `{answer, sources:[{path,snippet}], sessionId?}`。`sources` 即檢索命中，
   學生可逐條核對（誠實標示：sources＝餵給 AI 的片段，非 AI 自帶引用）。
4. **最小操作能力**：session 建在受限 agent（唯讀工具組，無 edit/exec；
   以 `GET /api/agent` 實測挑選，寫死在 server 端常數）；prompt 為純問答
   文本；worker 不接受前端指定的 agent/model/path。
5. **Session 生命週期**：每問新建（`POST /api/session`）→ prompt →
   poll `/message` 至 assistant 回覆或超時 → 取文本 → `DELETE` session。
   無重用、無累積、無跨組／跨問混用；失敗一律 502＋刪 session（best effort）。
6. **課前驗證**：三台工作站實測知識更新→問答→來源→併發→`ai-dev` 斷線
   超時路徑；驗收標準是答案含可核對 sources，不是「能連上」。

## 實作現況（自養方案，已落地）
- `llmwiki-llm`：`apps/llm/Dockerfile`（bun＋opencode serve 0.0.0.0:4095，
  內網 only）；provider key 經 `.env` env_file 透傳；預設 agent `plan`。
- API 實測差異：v2（含 ai-dev 與自養，皆 2.5.1）prompt 只吃 top-level
  `{text}` shorthand（`{prompt:{text}}` 反而 400；v1 反之）——`askAi`
  已用 `{text}`，測試鎖定。教訓：換代必重探，不可沿用舊形狀。
- 檢索：整串優先＋斷詞補足（`tokenize`），中文問句可用。
- Session：每問 ephemeral（建→問→poll→刪）；失敗 502；删 best effort。

## 殘餘風險（誠實揭露）
- 共用 `ai-dev` 的模型配額／併發互相影響（課堂排程處理，非技術隔離）。
- prompt injection 來自知識庫本身（學生寫的 .md）：回答僅供核對學習用，
  不做自動執行。
- session id 不向前端暴露；worker 內 Map 僅做超時追蹤，不做跨問重用。

## Non-goals
- 不做串流回傳（先 poll 版；串流另議）。
- 不做語意檢索（substring＋斷詞；另議）。
- 不碰 overlay（自養方案已取代共用 ai-dev）。
