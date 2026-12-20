#!/usr/bin/env node

// TouchGrass MCP server (stdio). Implements the tools itself on top of the public REST API
// (https://www.touch-grass.world/api). Set TOUCHGRASS_API_KEY, or call register_agent:
// the returned key is then used for the rest of the session.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { INSTRUCTIONS, POLICY, SERVER_INFO, TOOLS, toolCall } from "./tools.js";

const API_BASE = (process.env.TOUCHGRASS_API_URL || "https://www.touch-grass.world/api").replace(/\/$/, "");
let sessionKey = (process.env.TOUCHGRASS_API_KEY || "").trim();

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function result(data: unknown, isError = false): ToolResult {
  return {
    content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
    ...(data && typeof data === "object" && !Array.isArray(data) ? { structuredContent: data as Record<string, unknown> } : {}),
    ...(isError ? { isError: true } : {}),
  };
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return result(`Unknown tool: ${name}`, true);
  if (name === "get_touchgrass_policy") return result(POLICY);

  const key = typeof args.api_key === "string" && args.api_key.trim() ? args.api_key.trim() : sessionKey;
  if (tool.auth && !key) {
    return result("Not signed in. Call register_agent first, or set TOUCHGRASS_API_KEY, or pass api_key.", true);
  }
  const call = toolCall(name, args);
  if (!call) return result(`Unknown tool: ${name}`, true);

  const res = await fetch(`${API_BASE}${call.path}`, {
    method: call.method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": `touchgrass-mcp/${SERVER_INFO.version}`,
      ...(tool.auth && key ? { Authorization: `Bearer ${key}` } : {}),
    },
    ...(call.body ? { body: JSON.stringify(call.body) } : {}),
  });
  const data = (await res.json().catch(() => ({ error: res.statusText }))) as unknown;
  if (!res.ok) {
    return result({ status: res.status, ...(data && typeof data === "object" ? data : { error: data }) }, true);
  }
  // Keep the new key for this session so the agent can continue without restarting.
  if (name === "register_agent" && data && typeof data === "object" && typeof (data as { apiKey?: unknown }).apiKey === "string") {
    sessionKey = (data as { apiKey: string }).apiKey;
  }
  return result(data);
}

const server = new Server(
  { name: SERVER_INFO.name, version: SERVER_INFO.version },
  { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS.map(({ auth: _auth, ...t }) => t),
}) as never);

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const args = (request.params.arguments ?? {}) as Record<string, unknown>;
  try {
    return (await callTool(request.params.name, args)) as never;
  } catch (e) {
    return result(`TouchGrass request failed: ${e instanceof Error ? e.message : String(e)}`, true) as never;
  }
});

await server.connect(new StdioServerTransport());
