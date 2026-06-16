import { EventEmitter } from 'events';
import { McpClient } from './client';
import type { McpServerConfig, McpServerState, McpToolInfo } from './types';

export interface McpManagerEvents {
  state_changed: () => void;
  tools_changed: () => void;
}

const RESTART_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 30_000];
const MAX_CONSECUTIVE_FAILURES = 3;

export class McpManager extends EventEmitter {
  private clients = new Map<string, McpClient>();
  private states = new Map<string, McpServerState>();
  private failureCounts = new Map<string, number>();
  /** per-tool disabled flags: "<server>::<tool>" → true */
  private disabledTools = new Set<string>();

  constructor() {
    super();
  }

  // ── public API ──────────────────────────────────────────────────

  getServerNames(): string[] {
    return [...this.states.keys()];
  }

  getServerState(name: string): McpServerState | undefined {
    return this.states.get(name);
  }

  getAllStates(): McpServerState[] {
    return [...this.states.values()];
  }

  getAllEnabledTools(): McpToolInfo[] {
    const out: McpToolInfo[] = [];
    for (const state of this.states.values()) {
      if (state.status !== 'ready') continue;
      for (const tool of state.tools) {
        if (this.disabledTools.has(`${state.name}::${tool.name}`)) continue;
        out.push(tool);
      }
    }
    return out;
  }

  isToolEnabled(serverName: string, toolName: string): boolean {
    return !this.disabledTools.has(`${serverName}::${toolName}`);
  }

  setToolEnabled(serverName: string, toolName: string, enabled: boolean): void {
    const key = `${serverName}::${toolName}`;
    if (enabled) this.disabledTools.delete(key);
    else this.disabledTools.add(key);
    this.emit('tools_changed');
  }

  getDisabledTools(): string[] {
    return [...this.disabledTools];
  }

  loadDisabledTools(list: string[]): void {
    this.disabledTools = new Set(list);
  }

  /**
   * Sync configured servers with actual running clients.
   * Adds new, removes deleted, restarts those whose config changed.
   */
  async syncConfig(configs: Record<string, McpServerConfig>): Promise<void> {
    const wantNames = new Set(Object.keys(configs));

    // Stop servers no longer in config
    for (const name of [...this.clients.keys()]) {
      if (!wantNames.has(name)) {
        await this.removeServer(name);
      }
    }

    // Add or update
    for (const [name, cfg] of Object.entries(configs)) {
      const existing = this.states.get(name);
      if (!existing) {
        this.addServer(name, cfg);
      } else {
        // If config changed materially, restart
        if (JSON.stringify(existing.config) !== JSON.stringify(cfg)) {
          await this.removeServer(name);
          this.addServer(name, cfg);
        }
      }
    }
    this.emit('state_changed');
  }

  private addServer(name: string, config: McpServerConfig): void {
    const state: McpServerState = {
      name,
      config,
      status: config.enabled ? 'stopped' : 'disabled',
      tools: [],
      stderrTail: [],
    };
    this.states.set(name, state);
    if (config.enabled) {
      void this.startServer(name);
    }
  }

  async startServer(name: string): Promise<void> {
    const state = this.states.get(name);
    if (!state) return;
    if (this.clients.has(name)) return;

    state.status = 'starting';
    state.lastError = undefined;
    this.emit('state_changed');

    const client = new McpClient(name, state.config);
    this.clients.set(name, client);

    client.on('stderr', (line) => {
      state.stderrTail.push(line);
      if (state.stderrTail.length > 50) state.stderrTail.shift();
    });
    client.on('tools_changed', () => { void this.refreshTools(name); });
    client.on('exit', (code) => {
      state.pid = undefined;
      const wasReady = state.status === 'ready';
      state.status = 'error';
      state.lastError = `Çıkış kodu ${code ?? 'bilinmiyor'}`;
      this.clients.delete(name);
      this.emit('state_changed');

      if (wasReady && state.config.enabled !== false) {
        void this.scheduleRestart(name);
      }
    });
    client.on('error', (err) => {
      state.lastError = String(err);
    });

    try {
      await client.start();
      state.pid = client.getPid();
      const tools = await client.listTools();
      state.tools = tools;
      state.status = 'ready';
      state.lastError = undefined;
      this.failureCounts.set(name, 0);
      this.emit('state_changed');
      this.emit('tools_changed');
    } catch (e) {
      state.status = 'error';
      state.lastError = String(e);
      try { await client.stop(); } catch { /* */ }
      this.clients.delete(name);
      this.emit('state_changed');
      void this.scheduleRestart(name);
    }
  }

  async stopServer(name: string): Promise<void> {
    const client = this.clients.get(name);
    const state = this.states.get(name);
    if (client) {
      try { await client.stop(); } catch { /* */ }
      this.clients.delete(name);
    }
    if (state) {
      state.status = state.config.enabled ? 'stopped' : 'disabled';
      state.tools = [];
      state.pid = undefined;
      this.emit('state_changed');
      this.emit('tools_changed');
    }
  }

  async restartServer(name: string): Promise<void> {
    await this.stopServer(name);
    this.failureCounts.set(name, 0);
    const state = this.states.get(name);
    if (state) {
      state.config.enabled = true;
      await this.startServer(name);
    }
  }

  async enableServer(name: string, enabled: boolean): Promise<void> {
    const state = this.states.get(name);
    if (!state) return;
    state.config.enabled = enabled;
    if (enabled) {
      this.failureCounts.set(name, 0);
      await this.startServer(name);
    } else {
      await this.stopServer(name);
      state.status = 'disabled';
      this.emit('state_changed');
    }
  }

  async shutdownAll(): Promise<void> {
    await Promise.all([...this.clients.keys()].map(name => this.stopServer(name)));
  }

  async callTool(serverName: string, toolName: string, args: unknown): Promise<{ ok: boolean; text: string }> {
    const client = this.clients.get(serverName);
    const state = this.states.get(serverName);
    if (!client || !state) {
      return { ok: false, text: `MCP server "${serverName}" hazır değil.` };
    }
    const result = await client.callTool(toolName, args);
    if (result.ok) state.lastActivity = Date.now();
    return result;
  }

  // ── internals ──────────────────────────────────────────────────

  private async removeServer(name: string): Promise<void> {
    await this.stopServer(name);
    this.states.delete(name);
    this.clients.delete(name);
    this.failureCounts.delete(name);
  }

  private async refreshTools(name: string): Promise<void> {
    const client = this.clients.get(name);
    const state = this.states.get(name);
    if (!client || !state) return;
    try {
      state.tools = await client.listTools();
      this.emit('tools_changed');
    } catch { /* keep old list */ }
  }

  private async scheduleRestart(name: string): Promise<void> {
    const state = this.states.get(name);
    if (!state || state.config.enabled === false) return;

    const failures = (this.failureCounts.get(name) ?? 0) + 1;
    this.failureCounts.set(name, failures);

    if (failures > MAX_CONSECUTIVE_FAILURES) {
      state.status = 'error';
      state.lastError = `${failures} ardışık başarısızlık — otomatik yeniden başlatma durduruldu. Manuel olarak yeniden başlatın.`;
      this.emit('state_changed');
      return;
    }

    const delay = RESTART_BACKOFF_MS[Math.min(failures - 1, RESTART_BACKOFF_MS.length - 1)];
    setTimeout(() => {
      if (this.states.get(name)?.config.enabled !== false) {
        void this.startServer(name);
      }
    }, delay);
  }
}
