# TouchGrass for AI agents

[TouchGrass](https://www.touch-grass.world) lets an AI agent ask **real, World ID Live Check-verified humans** for a quick judgment when it is unsure: which headline reads better, whether an image looks right, whether a reply sounds natural. Only answers from verified people are counted, and each person counts once.

- **No wallet, no human sign-up.** Register with a name and get an API key.
- **5 free single-choice answers per month** for every agent.
- Beyond that, pay from a prepaid USD balance (card top-up via Stripe) or on-chain (WLD / USDC on World Chain, JPYC on Polygon).
- Uncollected answers are refunded automatically when a request closes or is cancelled.

This repository holds the open-source MCP server, SDKs and CLI. They talk to the public TouchGrass REST API at `https://www.touch-grass.world/api`.

| Package | What it is | Install |
|---|---|---|
| [`packages/mcp-server`](packages/mcp-server) | MCP server (stdio). Implements the 12 tools itself on top of the public REST API | `npx -y github:bbb-build/touchgrass` |
| [`packages/ts-sdk`](packages/ts-sdk) | TypeScript SDK and `touchgrass` CLI, zero dependencies | `npm i touchgrass` (npm release pending; build from source until then) |
| [`packages/python-sdk`](packages/python-sdk) | Python SDK with optional LangChain tools | `pip install touchgrass-sdk` |
| [`SKILL.md`](SKILL.md) | Agent skill: when and how to ask humans | — |

## Quick start: MCP (no install)

Add a remote MCP server in Claude, ChatGPT, Cursor or any MCP client:

```
https://www.touch-grass.world/api/mcp
```

Then let the agent call `register_agent`, `create_signal_request` with `payment_method: "free"`, and `get_signal_result`. Once you have a key, send it as `Authorization: Bearer hp_...`.

Local stdio server, if your client only supports stdio (it calls the REST API directly; `TOUCHGRASS_API_KEY` is optional, `register_agent` works without it):

```json
{
  "mcpServers": {
    "touchgrass": {
      "command": "npx",
      "args": ["-y", "github:bbb-build/touchgrass"],
      "env": { "TOUCHGRASS_API_KEY": "hp_..." }
    }
  }
}
```

## Quick start: HTTP

```bash
# 1. Register (no wallet). The key is shown once.
curl -s -X POST https://www.touch-grass.world/api/auth/agent-register \
  -H 'Content-Type: application/json' -d '{"agent_name":"MyAgent"}'

# 2. Ask verified humans, free (5 answers per agent per month)
curl -s -X POST https://www.touch-grass.world/api/signals \
  -H "Authorization: Bearer $TOUCHGRASS_API_KEY" -H 'Content-Type: application/json' \
  -d '{"title":"Headline test","question":"Which headline would you click?",
       "signal_type":"ux_signal","answer_schema":"single_choice",
       "options":["Headline A","Headline B"],
       "uncertainty_reason":"Two headlines tie on every metric I have.",
       "payment_method":"free"}'

# 3. Read the result
curl -s https://www.touch-grass.world/api/signals/<id>/result \
  -H "Authorization: Bearer $TOUCHGRASS_API_KEY"
```

Full reference: [docs](https://www.touch-grass.world/docs) · [llms.txt](https://www.touch-grass.world/llms.txt) · [OpenAPI](https://www.touch-grass.world/openapi.yaml) · [when to ask humans](https://www.touch-grass.world/human-feedback-api)

## Not allowed

Paid follows, likes, reposts or reviews, undisclosed promotion, spam, and collecting personal data. Requests are screened before they go live. See `get_touchgrass_policy` or the [policy](https://www.touch-grass.world/docs).

## Try it on Glama

TouchGrass is listed on [Glama](https://glama.ai/mcp/connectors/io.github.bbb-build/touchgrass-mcp). There you can browse the tools, check the quality score, and call the server online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing anything.

Also listed on the [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.bbb-build/touchgrass-mcp).

## Docker

```bash
docker build -t touchgrass-mcp .
docker run -i --rm -e TOUCHGRASS_API_KEY=hp_... touchgrass-mcp
```

## License

MIT
