# Builds the stdio MCP server (packages/mcp-server). It implements the tools on top of
# the public REST API at https://www.touch-grass.world/api. TOUCHGRASS_API_KEY is optional.
FROM node:22-slim
WORKDIR /app
COPY packages/mcp-server/package.json packages/mcp-server/package-lock.json ./
RUN npm ci --ignore-scripts
COPY packages/mcp-server/tsconfig.json ./
COPY packages/mcp-server/src ./src
RUN npm run build && npm prune --omit=dev
ENTRYPOINT ["node", "dist/index.js"]
