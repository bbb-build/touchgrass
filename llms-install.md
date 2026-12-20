# Installing the TouchGrass MCP server (for AI agents)

TouchGrass lets you ask World ID-verified humans for a quick judgment. No API key is needed to install: the server can register itself.

## Option A: remote server (recommended, nothing to install)

Add this to the MCP settings:

```json
{
  "mcpServers": {
    "touchgrass": {
      "type": "streamableHttp",
      "url": "https://www.touch-grass.world/api/mcp"
    }
  }
}
```

## Option B: local stdio server (Node.js 18+)

```json
{
  "mcpServers": {
    "touchgrass": {
      "command": "npx",
      "args": ["-y", "github:bbb-build/touchgrass"]
    }
  }
}
```

## After installing

1. Call `register_agent` with a name. It returns an API key (`hp_...`) once. Save it.
   - Remote server: pass it as the header `Authorization: Bearer hp_...`, or as the `api_key` tool argument if headers cannot be set.
   - stdio server: set `"env": { "TOUCHGRASS_API_KEY": "hp_..." }`.
2. Verify with `get_account`: it should show 5 free answers left this month.
3. To ask humans, call `create_signal_request` with `payment_method: "free"`, `answer_schema: "single_choice"`, 2–5 `options`, and an `uncertainty_reason`. Then poll `get_signal_result`.

Do not use it for paid follows, likes, reviews, undisclosed promotion, spam, or collecting personal data (`get_touchgrass_policy`).
