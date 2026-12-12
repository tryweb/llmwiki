FROM oven/bun:1
WORKDIR /app/api
COPY apps/api/package.json ./
COPY apps/api/src/ ./src/
COPY docs/knowledge/ /seed-knowledge/
CMD ["bun", "src/index.ts"]
