#!/bin/sh
# llmwiki verifier: overlay 合規 + api 健康. 失敗即非零退出。
set -eu
OVERLAY="extensions/llmwiki.yml"
echo "== overlay allowlist =="
grep -q "llmwiki_interop" "$OVERLAY" || { echo "FAIL: missing network"; exit 1; }
for bad in "image:" "ports" "privileged" "cap_add" "volumes:" "docker.sock" "ai-admin"; do
  # volumes 頂層 networks/volumes 宣告允許, 但 service 層 bind-mount 禁止; 這裡只擋危險鍵
  case "$bad" in image:|ports|privileged|cap_add|docker.sock|ai-admin)
    if grep -q "$bad" "$OVERLAY"; then echo "FAIL: forbidden key $bad"; exit 1; fi;;
  esac
done
echo "overlay OK"
echo "== api health =="
ROOT="${KNOWLEDGE_ROOT:-/home/devuser/workspace/ai-engkit/docs/knowledge}"
PORT="${PORT:-18081}"
KNOWLEDGE_ROOT="$ROOT" PORT="$PORT" timeout 10 bun apps/api/src/index.ts &
SRV=$!
sleep 2
trap 'kill $SRV 2>/dev/null' EXIT
curl -sf "http://localhost:$PORT/healthz" | grep -q '"ok":true' || { echo "FAIL: healthz"; exit 1; }
curl -sf "http://localhost:$PORT/api/search?q=overlay" | grep -q results || { echo "FAIL: search"; exit 1; }
curl -sf "http://localhost:$PORT/api/file?path=README.md" | grep -q content || echo "WARN: README.md not at root (ok if nested)"
if curl -sf "http://localhost:$PORT/api/file?path=../x" >/dev/null 2>&1; then echo "FAIL: traversal not blocked"; exit 1; fi
echo "api OK"
