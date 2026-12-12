# Tasks — llmwiki-ask-ai（待講師確認後執行）

- [ ] 1. 探針：在本環境打通 `ai-dev`（overlay 先行）→ `GET /api/agent`
      選唯讀 agent、`POST /api/session`→prompt→message→delete 全鏈路，
      記錄實際延遲與 body 形狀。驗證：留探針 log，不寫功能碼。
- [ ] 2. worker 實作 `askAi(question)`：本組檢索→組 prompt→建 session→
      poll→刪 session→回 `{answer,sources}`。超時／非 200 一律 502。
      驗證：單元（mock fetch）＋實機問答含 sources。
- [ ] 3. `/api/ask` 升級：沿用 hardening 校驗＋每問 ephemeral session；
      不暴露 sessionId／agent／model 參數。驗證：壞輸入 400、連續兩問
      session id 不同且舊 session 已刪。
- [ ] 4. 前端「AI 回答＋來源」區：沿用既有同源鏈路；來源逐條可點開檔。
      驗證：手測。
- [ ] 5. 課前三站驗收：知識更新→問答→來源→併發→斷線超時。驗證：檢查清單
      全勾。
