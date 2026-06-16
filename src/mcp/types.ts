// MCP (Model Context Protocol) types — stdio + http transports

export type McpTransport = 'stdio' | 'http';

export interface McpServerConfig {
  /** stdio: spawned process; http: streamable HTTP endpoint */
  type?: McpTransport;
  /** stdio only — executable */
  command?: string;
  /** stdio only — args */
  args?: string[];
  /** stdio only — extra env vars */
  env?: Record<string, string>;
  /** stdio only — working directory */
  cwd?: string;
  /** http only — endpoint URL */
  url?: string;
  /** http only — extra request headers */
  headers?: Record<string, string>;
  /** user explicitly enabled this server (defaults to false for safety) */
  enabled?: boolean;
}

export interface McpToolInfo {
  /** original tool name as reported by the server */
  name: string;
  description: string;
  /** raw JSON Schema from inputSchema */
  inputSchema: unknown;
  /** full namespaced name used internally: mcp__<server>__<tool> */
  qualifiedName: string;
  /** server name this tool belongs to */
  serverName: string;
  /** whether user has disabled this specific tool (overrides server-level enable) */
  disabled?: boolean;
}

export type McpServerStatus =
  | 'stopped'
  | 'starting'
  | 'ready'
  | 'error'
  | 'disabled';

export interface McpServerState {
  name: string;
  config: McpServerConfig;
  status: McpServerStatus;
  tools: McpToolInfo[];
  lastError?: string;
  /** last 50 lines of stderr (stdio transport) */
  stderrTail: string[];
  pid?: number;
  /** last time a tool from this server was successfully called */
  lastActivity?: number;
}

export interface McpCallResult {
  ok: boolean;
  text: string;
  /** raw response for debugging */
  raw?: unknown;
}
