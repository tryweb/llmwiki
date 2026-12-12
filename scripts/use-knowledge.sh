#!/bin/sh
# 用法: ./scripts/use-knowledge.sh [專案知識路徑]
# 例:  ./scripts/use-knowledge.sh ../ai-engkit/docs/knowledge
# 說明: DooD 環境下 host bind 看不到本容器的檔案,此腳本改用 docker cp
# (client 端解析路徑) 把指定專案的知識灌進 api 容器,重啟即生效。
# 正式 host (checkout 與 daemon 同機) 請直接用 KNOWLEDGE_HOST_PATH bind。
set -eu
cd "$(dirname "$0")/.."
SRC="${1:-../ai-engkit/docs/knowledge}"
[ -d "$SRC" ] || { echo "FAIL: 找不到目錄 $SRC"; exit 1; }
COUNT=$(find "$SRC" -name '*.md' | wc -l)
[ "$COUNT" -gt 0 ] || { echo "FAIL: $SRC 下沒有 .md 檔"; exit 1; }
echo "來源: $SRC (${COUNT} 個 .md)"
CID=$(docker compose ps -q llmwiki-api) || true
[ -n "$CID" ] || { echo "FAIL: api 容器未啟動,先 docker compose up -d"; exit 1; }
docker exec "$CID" sh -c 'rm -rf /seed-knowledge/* /knowledge/* 2>/dev/null; mkdir -p /seed-knowledge'
docker cp "$SRC/." "$CID:/seed-knowledge/"
# api 逐 request 重新掃描檔案,無需重啟、無需 rebuild,cp 完即生效
GATEWAY=$(docker network inspect llmwiki_interop --format '{{range .IPAM.Config}}{{.Gateway}}{{end}}')
echo "--- /api/tree (前 500 字元) ---"
curl -sf "http://$GATEWAY:8090/api/tree" | head -c 500
echo ""
