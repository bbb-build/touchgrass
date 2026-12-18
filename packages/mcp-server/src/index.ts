#!/usr/bin/env node

// stdio bridge to the hosted TouchGrass MCP server (https://www.touch-grass.world/api/mcp).
// Tools, validation and billing live on the server; this package only relays them,
// so it never goes stale when tools change.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const ENDPOINT =
  process.env.TOUCHGRASS_MCP_URL ||
  `${(process.env.TOUCHGRASS_API_URL || "https://www.touch-grass.world/api").replace(/\/$/, "")}/mcp`;
const API_KEY = process.env.TOUCHGRASS_API_KEY || "";

let seq = 0;
async function remote(method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": "touchgrass-mcp/0.4.0",
      ...(API_KEY ? { Authorization: `Bearer ${API_KEY}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }),
  });
  const data = (await res.json().catch(() => null)) as
    | { result?: unknown; error?: { message?: string } }
    | null;
  if (!res.ok || !data || data.error) {
    throw new Error(data?.error?.message || `TouchGrass MCP ${res.status}`);
  }
  return data.result as Record<string, unknown>;
}

const init = await remote("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "touchgrass-mcp-stdio", version: "0.4.0" },
}).catch(() => null);

const server = new Server(
  { name: "touchgrass", version: "0.4.0" },
  {
    capabilities: { tools: {} },
    ...(typeof init?.instructions === "string" ? { instructions: init.instructions } : {}),
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  const result = await remote("tools/list");
  return { tools: (result.tools as unknown[]) ?? [] } as never;
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  try {
    return (await remote("tools/call", {
      name: request.params.name,
      arguments: request.params.arguments ?? {},
    })) as never;
  } catch (e) {
    return {
      content: [{ type: "text" as const, text: `Error: ${e instanceof Error ? e.message : String(e)}` }],
      isError: true,
    };
  }
});

await server.connect(new StdioServerTransport());
