FROM oven/bun:1
RUN bun add -g opencode-ai
WORKDIR /workspace
EXPOSE 4095
# OPENCODE_SERVER_PASSWORD 由 compose 傳入；未設則內網免認證（課堂內網假設）
CMD ["opencode", "serve", "--hostname", "0.0.0.0", "--port", "4095"]
