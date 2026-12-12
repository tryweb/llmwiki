# knowledge-query (現況規格,codegraph 分析基線)

> 來源：`apps/api/src/index.ts` 全文（codegraph verbatim 回傳，兩次 explore
> 確認一致）＋ blast radius：`walk` 2 呼叫點、`snippet`/`json` 各 1、
> `CONFIGURED_ROOT` 2 呼叫點；`index.test.ts` 僅鏡像邏輯未 import 本體。

## 端點

- `GET /healthz` → `{ok, root}`，`root` 為啟動時決定的 `ROOT`。
- `GET /api/tree` → 遞迴列出 `ROOT` 下 `.md`（相對路徑）；`walk` 丟錯時
  回 500（有 try）。
- `GET /api/search?q=` → 空字串回 `[]`；前 500 檔全文 substring
  （case-insensitive），取前 20 筆＋`snippet(text,q)`（命中前 80 字＋後 200 字；
  未命中回前 200 字）。
- `GET /api/file?path=` → 擋空、`..`、絕對路徑（403）；`join` 後再驗
  `startsWith(ROOT)`；讀不到回 404。
- `POST /api/ask` → **stub**：字串拼裝回傳，不發任何外部請求；
  `OPENCODE_URL` 僅回顯用。`question` 無驗證、無認證。
- 其餘路徑 → 404；`OPTIONS` 回 CORS 空回應。

## 啟動決策（frozen ROOT）

啟動時 `walk(CONFIGURED_ROOT)`：丟錯或零檔且 `walk(/seed-knowledge)`
成功 → `ROOT=/seed-knowledge`，否則維持。決策後不再變動；
`use-knowledge.sh` 依賴此點（cp 進 `/seed-knowledge` 即生效，逐 request
重掃故免重啟）。

## 已知缺口（→ llmwiki-hardening，已全數修復）

1. ~~`/api/search` 的 `walk(ROOT)` 無 try~~ → 已修：`walk` 逐目錄容錯＋
   search 外層 try（500 JSON）。
2. ~~L76 無 CORS/JSON header~~ → 已修：統一走 `json()`，403 帶 CORS。
3. ~~測試鏡像副本~~ → 已修：測試 import `lib.ts` 本體（9 項，14 expects）。
4. ~~寫死上限、無單檔上限~~ → 已修：常數維持 500/20（不做 env 配置），
   單檔 1MB 固定截斷＋`truncated` 標記。
5. ~~`/api/ask` 無驗證~~ → 已修：空 question／非 JSON／超 2000 字→400；
   認證延至接 ai-dev change（stub 不預付）。
