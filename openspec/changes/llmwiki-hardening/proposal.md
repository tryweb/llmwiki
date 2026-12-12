# llmwiki-hardening — API 強固化

## Why
codegraph 分析 `apps/api/src/index.ts`（verbatim 兩次確認）發現 5 處與
`specs/knowledge-query/spec.md` 行為不一致或缺防護（見 spec「已知缺口」）。
`/api/ask` 要接 ai-dev 前必須先收斂輸入驗證與認證，否則公網經 web 反代
可直打 LLM 通道。

## What
1. `/api/search` 的 `walk` 加 try／逐目錄容錯（單一子目錄不可讀不炸整單）。
2. `/api/file` L76 統一走 `json()`（CORS/JSON header 一致）。
3. 測試改 import 本體：`snippet`、`walk`（fixture）、路徑守衛、
   ROOT fallback；刪鏡像副本。
4. 上限維持常數（500 檔／20 筆，不做 env 可配置）＋單檔讀取固定上限
   1MB（超限截斷並標記 `truncated:true`）。
5. `/api/ask` 只加 `question` 必填校驗（空→400、超 2000 字→400）；
   認證（token／capability）延到接 ai-dev 的 change 再做，stub 階段不預付。

## Non-goals
- 不接 ai-dev（另開 change）。
- 不改檢索語義（仍 substring；語意搜尋另議）。
- 不動 overlay／compose／前端（除非測試需要）。
