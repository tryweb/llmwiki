# DooD 下 bind 掛載拿到空目錄

## Context
開發容器採 Docker-out-of-Docker：容器內執行的 `docker` 操作的是 host 的
daemon。llmwiki 的 `llmwiki-web` 用 bind 掛載 `./apps/web/nginx.conf`
（單檔）進 `nginx:alpine`，`llmwiki-api` 用 bind 掛載知識庫目錄。

## Problem
1. `docker compose up` 時 web 起不來：
   `error mounting ".../apps/web/nginx.conf" to rootfs at
   "/etc/nginx/conf.d/default.conf": not a directory`。
   host 上沒有該檔案時 daemon 會自動建一個**目錄**，目錄蓋檔案即炸。
2. 知識庫 bind（`../ai-engkit/docs/knowledge:/knowledge:ro`）掛上來是空的，
   api 一直掉回 seed fallback，改 `.env` 也無效。

## Solution
- 程式碼一律烘入 image，不再 bind 單檔：`apps/web/Dockerfile`
 （`COPY index.html nginx.conf`）、`apps/api/Dockerfile`
 （`COPY src/`），compose 改 `build:`。
- 知識庫走「bind + seed fallback + 切換腳本」三層：
  `index.ts` 啟動時若 `KNOWLEDGE_ROOT` 為空改讀 `/seed-knowledge`
 （建置期烘入快照）；`scripts/use-knowledge.sh <路徑>` 用 `docker cp`
 （client 端解析路徑，看得到容器內檔案）灌進容器，可寫的
  `/seed-knowledge`，免 rebuild、免 restart（api 逐 request 重新 walk）。
- `.env` 的 `KNOWLEDGE_HOST_PATH` 只在「checkout 與 daemon 同機」的正式
  host 有效；DooD 開發容器換專案一律用腳本。
- 新增／修改 `.md` 後網頁看不到，先比對三處再動手：
  `find docs/knowledge -name '*.md'`（host 現況）→
  `docker exec <api> ls -R /seed-knowledge`（容器實際吃的）→
  `/api/tree`（API 吐什麼）。bind 空＋seed 舊＝跑
  `./scripts/use-knowledge.sh ./docs/knowledge`，再用 `/api/tree` 與
  `/api/file?path=` 驗；全程免重建免重啟。

## Why It Works
bind 的 source 路徑由 **daemon 端**解析，不是 client 端。`docker build`
的 context 由 client 送過去、`docker cp` 的本地路徑由 client 解析，
兩者都看得到容器內檔案，所以在 DooD 下可靠。

## Side Effects / Tradeoffs
- `docker compose up -d --build` 會重建容器，`docker cp` 灌的內容回到
  image 內 seed 快照，需重跑 `use-knowledge.sh`。
- 同容器內 `localhost:<port>` 連不到 sibling 容器，驗證走
  `docker network inspect <net> --format '{{range .IPAM.Config}}{{.Gateway}}{{end}}'` 拿到的 gateway。

## Evidence
- web 掛載失敗的 daemon 報錯（`not a directory ... Check if the specified
  host path exists`），改 Dockerfile 後 `docker ps` 兩容器 Up。
- `docker exec ls /knowledge` 為空、`docker inspect` 掛載源在 host 無檔；
  `./scripts/use-knowledge.sh ../ai-engkit/docs/knowledge` 後
  `/api/tree` 列出 152 檔、`search?q=overlay` 命中。
- `./scripts/use-knowledge.sh ../MyWork/docs/knowledge`：42 檔，
  中文 `q=慕尼黑` 與英文 `q=psalm` 皆命中，無重啟（uptime 不動）。
- repo 新增 `troubleshooting/opencode-go-model-ref-timeout.md` 後網頁仍只列
  4 檔：`docker exec` 見 `/knowledge` 空、`ls -R /seed-knowledge` 無新檔，
  確診 seed 舊；跑 `./scripts/use-knowledge.sh ./docs/knowledge` 後
  `/api/tree` 列 5 檔、`api/file` 取回新檔全文。

## Related Files
- `docker-compose.yml`（`build:`、api 無 `ports`、web 唯一對外埠）
- `apps/web/Dockerfile`、`apps/api/Dockerfile`
- `apps/api/src/index.ts`（seed fallback、逐 request walk）
- `scripts/use-knowledge.sh`、`.env.example`、`README.md`

## Tags
- dood
- docker-compose
- bind-mount
- troubleshooting
