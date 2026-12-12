FROM oven/bun:1
# 與 ai-dev 同代：@opencode/cli 2.5.1（v2 線；ai-engkit Dockerfile 同版本）。
# --trust 必需：postinstall.mjs 選 native binary。
RUN bun install -g --trust @opencode/cli@2.5.1
WORKDIR /workspace
EXPOSE 4095
# OPENCODE_SERVER_PASSWORD 由 compose 傳入；未設則內網免認證（課堂內網假設）
CMD ["opencode", "serve", "--hostname", "0.0.0.0", "--port", "4095"]
