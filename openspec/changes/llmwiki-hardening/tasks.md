# Tasks — llmwiki-hardening

- [ ] 1. `walk` 逐目錄 try/catch（`readdir`/`stat` 失敗略過該目錄），
      `/api/search` 外層再包 try（500 JSON）。驗證：fixture 含無權限子目錄，
      `bun test` 綠、`search` 回 200。
- [ ] 2. L76 改 `json({error:"forbidden"},403)`。驗證：`curl …/file?path=x`
      與 traversal 回應 header 一致（含 CORS）。
- [ ] 3. 測試 import 本體：`snippet`、`walk`（tmp fixture 含子目錄／非 md／
      空檔）、路徑守衛表、ROOT fallback（空 dir→seed）。刪鏡像副本。
      驗證：`bun test` 全綠。
- [ ] 4. 單檔 1MB 固定截斷（回傳 `truncated:true`）；500/20 維持常數。
      驗證：大檔回傳截斷標記。
- [ ] 5. `/api/ask` 校驗：空 question→400，超 2000 字→400。
      認證延至接 ai-dev change。驗證：curl 打兩種壞輸入皆 400。
- [ ] 6. 更新 `specs/knowledge-query/spec.md`（缺口章節改為已修復＋行為），
      `docker compose config --quiet`＋全鏈路複測。
