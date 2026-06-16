import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { EventEmitter } from 'events';
import type { McpServerConfig, McpToolInfo } from './types';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
  method?: string;
  params?: unknown;
}

const PROTOCOL_VERSION = '2025-06-18';
const CLIENT_INFO = { name: 'obsidian-llm-assistant', version: '1.0.0' };

export interface McpClientEvents {
  ready: () => void;
  tools_changed: () => void;
  exit: (code: number | null) => void;
  stderr: (line: string) => void;
  error: (err: Error) => void;
}

/**
 * Single MCP server client over stdio (JSON-RPC 2.0).
 * Implements the minimal subset needed for tools (initialize, tools/list, tools/call,
 * notifications/tools/list_changed, ping).
 */
export class McpClient extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private initialized = false;
  private closing = false;
  private stderrTail: string[] = [];

  constructor(public readonly name: string, public readonly config: McpServerConfig) {
    super();
  }

  isRunning(): boolean { return !!this.child && !this.closing; }
  getStderrTail(): string[] { return [...this.stderrTail]; }
  getPid(): number | undefined { return this.child?.pid; }

  async start(): Promise<void> {
    if (this.child) return;
    if (this.config.type && this.config.type !== 'stdio') {
      throw new Error(`HTTP transport not yet supported (${this.config.type})`);
    }
    if (!this.config.command) {
      throw new Error('command is required for stdio transport');
    }

    const env = { ...process.env, ...(this.config.env ?? {}) };
    this.child = spawn(this.config.command, this.config.args ?? [], {
      env: env as NodeJS.ProcessEnv,
      cwd: this.config.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.child.stdout.setEncoding('utf-8');
    this.child.stderr.setEncoding('utf-8');

    this.child.stdout.on('data', (chunk: string) => this.handleStdout(chunk));
    this.child.stderr.on('data', (chunk: string) => this.handleStderr(chunk));
    this.child.on('exit', (code) => {
      this.closing = true;
      this.initialized = false;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('MCP server exited'));
      }
      this.pending.clear();
      this.emit('exit', code);
    });
    this.child.on('error', (err) => this.emit('error', err));

    // Handshake
    await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      clientInfo: CLIENT_INFO,
    }, 15_000);

    this.notify('notifications/initialized');
    this.initialized = true;
    this.emit('ready');
  }

  async stop(): Promise<void> {
    if (!this.child) return;
    this.closing = true;
    const child = this.child;
    this.child = null;
    try { child.stdin.end(); } catch { /* */ }
    // Give it a grace period then kill
    const killTimer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* */ }
    }, 3000);
    await new Promise<void>(resolve => {
      child.once('exit', () => { clearTimeout(killTimer); resolve(); });
      try { child.kill('SIGTERM'); } catch { /* */ }
    });
  }

  async listTools(): Promise<McpToolInfo[]> {
    if (!this.initialized) throw new Error('MCP client not initialized');
    const res = await this.request('tools/list', {}) as { tools?: Array<{ name: string; description?: string; inputSchema?: unknown }> };
    const tools = res.tools ?? [];
    return tools.map(t => ({
      name: t.name,
      description: t.description ?? '',
      inputSchema: t.inputSchema ?? { type: 'object', properties: {} },
      qualifiedName: `mcp__${this.name}__${t.name}`,
      serverName: this.name,
    }));
  }

  async callTool(name: string, args: unknown): Promise<{ ok: boolean; text: string; raw?: unknown }> {
    if (!this.initialized) throw new Error('MCP client not initialized');
    try {
      const res = await this.request('tools/call', { name, arguments: args ?? {} }, 60_000) as {
        content?: Array<{ type: string; text?: string }>;
        isError?: boolean;
      };
      const text = (res.content ?? [])
        .map(part => part.type === 'text' ? (part.text ?? '') : `[${part.type}]`)
        .join('\n');
      return { ok: !res.isError, text: text || '(boş yanıt)', raw: res };
    } catch (e) {
      return { ok: false, text: `MCP hata: ${String(e)}` };
    }
  }

  async ping(): Promise<boolean> {
    try { await this.request('ping', {}, 5000); return true; } catch { return false; }
  }

  // ── internals ─────────────────────────────────────────────────────

  private handleStdout(chunk: string): void {
    this.buffer += chunk;
    // MCP stdio framing: one JSON-RPC message per line (LF-delimited)
    let nl = this.buffer.indexOf('\n');
    while (nl >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (line) this.dispatchMessage(line);
      nl = this.buffer.indexOf('\n');
    }
  }

  private handleStderr(chunk: string): void {
    for (const line of chunk.split('\n')) {
      const t = line.trim();
      if (!t) continue;
      this.stderrTail.push(t);
      if (this.stderrTail.length > 50) this.stderrTail.shift();
      this.emit('stderr', t);
    }
  }

  private dispatchMessage(line: string): void {
    let msg: JsonRpcResponse;
    try { msg = JSON.parse(line); } catch { return; }

    // Notification from server (no id)
    if (msg.method && msg.id === undefined) {
      if (msg.method === 'notifications/tools/list_changed') {
        this.emit('tools_changed');
      }
      return;
    }

    if (typeof msg.id !== 'number') return;
    const pending = this.pending.get(msg.id);
    if (!pending) return;
    this.pending.delete(msg.id);
    clearTimeout(pending.timer);
    if (msg.error) {
      pending.reject(new Error(msg.error.message ?? 'MCP error'));
    } else {
      pending.resolve(msg.result);
    }
  }

  private request(method: string, params: unknown, timeoutMs = 30_000): Promise<unknown> {
    const id = this.nextId++;
    const req: JsonRpcRequest = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP ${method} timeout`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.writeLine(JSON.stringify(req));
    });
  }

  private notify(method: string, params?: unknown): void {
    this.writeLine(JSON.stringify({ jsonrpc: '2.0', method, params }));
  }

  private writeLine(json: string): void {
    if (!this.child) throw new Error('MCP server not started');
    this.child.stdin.write(json + '\n');
  }
}
