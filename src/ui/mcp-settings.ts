import { Notice, Setting, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import type LLMAssistantPlugin from '../main';
import type { McpServerConfig, McpServerState, McpServerStatus } from '../mcp/types';
import { PromptModal } from './prompt-modal';

const STATUS_LABEL: Record<McpServerStatus, string> = {
  stopped:  'Durduruldu',
  starting: 'Başlatılıyor…',
  ready:    'Hazır',
  error:    'Hata',
  disabled: 'Devre dışı',
};

const STATUS_CLASS: Record<McpServerStatus, string> = {
  stopped:  'llm-mcp-status-stopped',
  starting: 'llm-mcp-status-starting',
  ready:    'llm-mcp-status-ready',
  error:    'llm-mcp-status-error',
  disabled: 'llm-mcp-status-disabled',
};

const DANGEROUS_COMMANDS = new Set(['sh', 'bash', 'zsh', 'fish', 'cmd', 'powershell', 'pwsh']);

export class McpSettingsRenderer {
  private container!: HTMLElement;

  constructor(private app: App, private plugin: LLMAssistantPlugin) {
    // Re-render when state changes externally (server starts/stops/etc.)
    this.plugin.mcpManager.on('state_changed', () => this.refresh());
    this.plugin.mcpManager.on('tools_changed', () => this.refresh());
  }

  render(parent: HTMLElement): void {
    this.container = parent;
    this.refresh();
  }

  private refresh(): void {
    if (!this.container) return;
    this.container.empty();

    this.container.createEl('h2', { text: 'MCP — Model Context Protocol' });
    this.container.createEl('p', {
      text:
        'Üçüncü taraf MCP sunucuları (filesystem, github, brave-search vb.) ' +
        'ekleyerek asistanın araç setini genişletebilirsin. Her sunucu ayrı bir ' +
        'process olarak çalışır; her aracı tek tek aç/kapat ile yönetebilirsin.',
      cls: 'llm-setting-hint',
    });

    new Setting(this.container)
      .setName('MCP sistemi etkin')
      .setDesc('Kapatılırsa tüm MCP sunucuları durdurulur ve araçları çağrılamaz.')
      .addToggle(t => t
        .setValue(this.plugin.settings.mcpEnabled)
        .onChange(async v => {
          this.plugin.settings.mcpEnabled = v;
          await this.plugin.saveSettings();
          await this.plugin.applyMcpConfig();
          this.refresh();
        }));

    // Action row: add / import / open json
    const actions = this.container.createEl('div', { cls: 'llm-mcp-actions' });

    const addBtn = actions.createEl('button', { cls: 'llm-btn-primary' });
    const addIc = addBtn.createEl('span'); setIcon(addIc, 'plus');
    addBtn.createEl('span', { text: 'Sunucu Ekle' });
    addBtn.addEventListener('click', () => this.openAddServerModal());

    const importBtn = actions.createEl('button', { cls: 'llm-btn-secondary' });
    const importIc = importBtn.createEl('span'); setIcon(importIc, 'download');
    importBtn.createEl('span', { text: 'Claude Desktop\'dan İçe Aktar' });
    importBtn.addEventListener('click', () => this.importFromClaudeDesktop());

    const jsonBtn = actions.createEl('button', { cls: 'llm-btn-secondary' });
    const jsonIc = jsonBtn.createEl('span'); setIcon(jsonIc, 'code');
    jsonBtn.createEl('span', { text: 'Ham JSON Düzenle' });
    jsonBtn.addEventListener('click', () => this.openRawJsonModal());

    // Server list
    const states = this.plugin.mcpManager.getAllStates();
    if (states.length === 0) {
      const empty = this.container.createEl('div', { cls: 'llm-mcp-empty' });
      empty.createEl('div', { text: 'Henüz MCP sunucusu eklenmedi.', cls: 'llm-mcp-empty-title' });
      empty.createEl('div', {
        text: 'Örnek: filesystem sunucusu için command=npx, args=[-y, @modelcontextprotocol/server-filesystem, /Users/me/Documents]',
        cls: 'llm-setting-hint',
      });
      return;
    }

    for (const state of states) {
      this.renderServerCard(state);
    }
  }

  private renderServerCard(state: McpServerState): void {
    const card = this.container.createEl('div', { cls: 'llm-mcp-card' });

    // Header row: status dot + name + status text + actions
    const header = card.createEl('div', { cls: 'llm-mcp-card-header' });
    const dot = header.createEl('span', { cls: `llm-mcp-status-dot ${STATUS_CLASS[state.status]}` });
    void dot;
    header.createEl('span', { text: state.name, cls: 'llm-mcp-card-name' });
    header.createEl('span', { text: STATUS_LABEL[state.status], cls: `llm-mcp-card-status ${STATUS_CLASS[state.status]}` });

    if (state.tools.length > 0 && state.status === 'ready') {
      header.createEl('span', { text: `${state.tools.length} araç`, cls: 'llm-mcp-card-count' });
    }

    const headerActions = header.createEl('div', { cls: 'llm-mcp-card-actions' });

    // Enable toggle
    const toggleBtn = headerActions.createEl('button', {
      cls: 'llm-mcp-icon-btn',
      attr: { title: state.config.enabled ? 'Devre dışı bırak' : 'Etkinleştir' },
    });
    setIcon(toggleBtn, state.config.enabled ? 'circle-pause' : 'circle-play');
    toggleBtn.addEventListener('click', async () => {
      await this.plugin.mcpManager.enableServer(state.name, !state.config.enabled);
      this.plugin.settings.mcpServers[state.name].enabled = !state.config.enabled;
      await this.plugin.saveSettings();
    });

    // Restart
    if (state.status === 'ready' || state.status === 'error') {
      const restartBtn = headerActions.createEl('button', {
        cls: 'llm-mcp-icon-btn',
        attr: { title: 'Yeniden başlat' },
      });
      setIcon(restartBtn, 'rotate-cw');
      restartBtn.addEventListener('click', async () => {
        await this.plugin.mcpManager.restartServer(state.name);
      });
    }

    // Edit
    const editBtn = headerActions.createEl('button', {
      cls: 'llm-mcp-icon-btn',
      attr: { title: 'Düzenle' },
    });
    setIcon(editBtn, 'pencil');
    editBtn.addEventListener('click', () => this.openEditServerModal(state.name));

    // Delete
    const delBtn = headerActions.createEl('button', {
      cls: 'llm-mcp-icon-btn llm-mcp-icon-danger',
      attr: { title: 'Sil' },
    });
    setIcon(delBtn, 'trash-2');
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(`"${state.name}" sunucusu silinsin mi?`)) return;
      delete this.plugin.settings.mcpServers[state.name];
      await this.plugin.saveSettings();
      await this.plugin.applyMcpConfig();
      this.refresh();
    });

    // Body
    const body = card.createEl('div', { cls: 'llm-mcp-card-body' });

    // Command / URL line
    if (state.config.type === 'http') {
      body.createEl('div', { text: `HTTP: ${state.config.url}`, cls: 'llm-mcp-meta llm-mcp-mono' });
    } else {
      const cmdLine = [state.config.command, ...(state.config.args ?? [])].filter(Boolean).join(' ');
      body.createEl('div', { text: cmdLine || '(komut belirtilmedi)', cls: 'llm-mcp-meta llm-mcp-mono' });
    }

    // Error line
    if (state.lastError) {
      body.createEl('div', { text: `Hata: ${state.lastError}`, cls: 'llm-mcp-error' });
    }

    // Stderr tail (collapsible)
    if (state.stderrTail.length > 0) {
      const details = body.createEl('details');
      details.createEl('summary', { text: `stderr (${state.stderrTail.length} satır)` });
      const pre = details.createEl('pre', { cls: 'llm-mcp-stderr' });
      pre.textContent = state.stderrTail.join('\n');
    }

    // Tools list with per-tool enable toggle
    if (state.tools.length > 0) {
      const toolsWrap = body.createEl('div', { cls: 'llm-mcp-tools' });
      const toolsHeader = toolsWrap.createEl('div', { cls: 'llm-mcp-tools-header' });
      toolsHeader.createEl('span', { text: 'Araçlar', cls: 'llm-mcp-tools-title' });

      // Bulk toggle
      const allEnabled = state.tools.every(t => this.plugin.mcpManager.isToolEnabled(state.name, t.name));
      const bulkBtn = toolsHeader.createEl('button', {
        cls: 'llm-mcp-bulk-btn',
        text: allEnabled ? 'Hepsini kapat' : 'Hepsini aç',
      });
      bulkBtn.addEventListener('click', async () => {
        for (const tool of state.tools) {
          this.plugin.mcpManager.setToolEnabled(state.name, tool.name, !allEnabled);
        }
        this.plugin.settings.mcpDisabledTools = this.plugin.mcpManager.getDisabledTools();
        await this.plugin.saveSettings();
        this.refresh();
      });

      const list = toolsWrap.createEl('div', { cls: 'llm-mcp-tool-list' });
      for (const tool of state.tools) {
        const enabled = this.plugin.mcpManager.isToolEnabled(state.name, tool.name);
        const row = list.createEl('div', { cls: 'llm-mcp-tool-row' + (enabled ? '' : ' disabled') });

        const checkbox = row.createEl('input', { type: 'checkbox' } as DomElementInfo);
        (checkbox as HTMLInputElement).checked = enabled;
        checkbox.addEventListener('change', async () => {
          this.plugin.mcpManager.setToolEnabled(
            state.name,
            tool.name,
            (checkbox as HTMLInputElement).checked,
          );
          this.plugin.settings.mcpDisabledTools = this.plugin.mcpManager.getDisabledTools();
          await this.plugin.saveSettings();
          row.toggleClass('disabled', !(checkbox as HTMLInputElement).checked);
        });

        const text = row.createEl('div', { cls: 'llm-mcp-tool-text' });
        text.createEl('div', { text: tool.name, cls: 'llm-mcp-tool-name' });
        if (tool.description) {
          text.createEl('div', {
            text: tool.description.length > 120 ? tool.description.slice(0, 117) + '…' : tool.description,
            cls: 'llm-mcp-tool-desc',
          });
        }
      }
    }
  }

  // ── modals ────────────────────────────────────────────────────────

  private openAddServerModal(): void {
    new PromptModal(
      this.app,
      'Sunucu adı (örn. filesystem, github)',
      '',
      async (name) => {
        if (!name) return;
        if (this.plugin.settings.mcpServers[name]) {
          new Notice('Bu isimde bir sunucu zaten var.');
          return;
        }
        this.plugin.settings.mcpServers[name] = {
          type: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
          enabled: false,
        };
        await this.plugin.saveSettings();
        this.openEditServerModal(name);
      },
    ).open();
  }

  private openEditServerModal(serverName: string): void {
    const cfg = this.plugin.settings.mcpServers[serverName];
    if (!cfg) return;

    const json = JSON.stringify(cfg, null, 2);
    new PromptModal(
      this.app,
      `${serverName} — yapılandırma (JSON)`,
      json,
      async (val) => {
        if (!val) return;
        try {
          const parsed = JSON.parse(val) as McpServerConfig;
          // Safety check on command
          if (parsed.command && DANGEROUS_COMMANDS.has(parsed.command.toLowerCase())) {
            if (!window.confirm(
              `Komut "${parsed.command}" doğrudan bir shell — bu güvenlik riski yaratabilir. Yine de kaydedilsin mi?`,
            )) return;
          }
          this.plugin.settings.mcpServers[serverName] = parsed;
          await this.plugin.saveSettings();
          await this.plugin.applyMcpConfig();
          this.refresh();
        } catch (e) {
          new Notice('Geçersiz JSON: ' + String(e));
        }
      },
    ).open();
  }

  private openRawJsonModal(): void {
    const all = { mcpServers: this.plugin.settings.mcpServers };
    const json = JSON.stringify(all, null, 2);
    new PromptModal(
      this.app,
      'Tüm MCP yapılandırması (JSON)',
      json,
      async (val) => {
        if (!val) return;
        try {
          const parsed = JSON.parse(val) as { mcpServers?: Record<string, McpServerConfig> };
          if (!parsed.mcpServers || typeof parsed.mcpServers !== 'object') {
            new Notice('Beklenen biçim: { "mcpServers": { ... } }');
            return;
          }
          this.plugin.settings.mcpServers = parsed.mcpServers;
          await this.plugin.saveSettings();
          await this.plugin.applyMcpConfig();
          this.refresh();
          new Notice('MCP yapılandırması güncellendi.');
        } catch (e) {
          new Notice('Geçersiz JSON: ' + String(e));
        }
      },
    ).open();
  }

  private async importFromClaudeDesktop(): Promise<void> {
    const paths: string[] = [];
    const home = (await import('os')).homedir();
    const path = await import('path');
    paths.push(path.join(home, 'Library/Application Support/Claude/claude_desktop_config.json'));
    paths.push(path.join(home, '.config/Claude/claude_desktop_config.json'));
    paths.push(path.join(home, 'AppData/Roaming/Claude/claude_desktop_config.json'));

    const fs = await import('fs/promises');
    for (const p of paths) {
      try {
        const raw = await fs.readFile(p, 'utf-8');
        const parsed = JSON.parse(raw) as { mcpServers?: Record<string, McpServerConfig> };
        if (!parsed.mcpServers) continue;
        // Merge — don't overwrite existing
        let added = 0;
        for (const [name, cfg] of Object.entries(parsed.mcpServers)) {
          if (this.plugin.settings.mcpServers[name]) continue;
          this.plugin.settings.mcpServers[name] = { ...cfg, enabled: false };
          added++;
        }
        await this.plugin.saveSettings();
        await this.plugin.applyMcpConfig();
        this.refresh();
        new Notice(`${added} sunucu içe aktarıldı (${p}). Etkinleştirmek için her birini aç.`);
        return;
      } catch { /* try next */ }
    }
    new Notice('Claude Desktop yapılandırması bulunamadı.');
  }
}

interface DomElementInfo { type?: string }
