/**
 * TouchGrass tool definitions. Each tool maps onto one call of the public REST API
 * (https://www.touch-grass.world/api). The hosted MCP endpoint uses the same definitions.
 */
export declare const SERVER_INFO: {
    readonly name: "touchgrass";
    readonly version: "0.5.0";
};
export declare const INSTRUCTIONS: string;
type JsonSchema = Record<string, unknown>;
export type ToolDef = {
    name: string;
    title: string;
    description: string;
    inputSchema: JsonSchema;
    annotations: JsonSchema;
    auth: boolean;
};
export declare const TOOLS: ToolDef[];
export declare const POLICY: {
    allowed: string[];
    prohibited: string[];
    screening: string;
};
export type Call = {
    method: string;
    path: string;
    body?: Record<string, unknown>;
};
/** REST call behind a tool (path relative to the API base), or null for tools answered locally. */
export declare function toolCall(name: string, args: Record<string, unknown>): Call | null;
export {};
