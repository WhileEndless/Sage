import { Plugin, Notice, MarkdownView, type Editor } from 'obsidian';
import type { LLMAssistantSettings } from './types';
import { DEFAULT_SETTINGS } from './settings';
import { setLocale, t } from './i18n';
import { BackendDetector } from './api/detector';
import type { LLMProvider } from './api/base';
import { OllamaProvider } from './api/ollama';
import { LMStudioProvider } from './api/lmstudio';
import { VectorStore } from './rag/vectorstore';
import { EmbeddingProvider } from './rag/embeddings';
import { VaultIndexer } from './rag/indexer';
import { PermissionStore } from './permissions/permission-store';
import { PermissionManager } from './permissions/permission-manager';
import { ApprovalQueue } from './permissions/approval-queue';
import { ApprovalModal } from './permissions/approval-modal';
import { ConversationMemory } from './agent/memory';
import { UserMemory } from './agent/user-memory';
import { StyleProfileAnalyzer } from './agent/style-profile';
import { ContextBuilder } from './agent/context-builder';
import { ToolExecutor } from './agent/tool-executor';
import { VaultCheckpoint } from './agent/vault-checkpoint';
import type { ToolContext } from './agent/tools/base-tool';
import { ReadNoteTool } from './agent/tools/read-note';
import { WriteNoteTool } from './agent/tools/write-note';
import { CreateNoteTool } from './agent/tools/create-note';
import { AppendNoteTool } from './agent/tools/append-note';
import { DeleteNoteTool } from './agent/tools/delete-note';
import { MoveNoteTool } from './agent/tools/move-note';
import { CreateFolderTool } from './agent/tools/create-folder';
import { RenameFolderTool } from './agent/tools/rename-folder';
import { DeleteFolderTool } from './agent/tools/delete-folder';
import { ListFolderTool } from './agent/tools/list-folder';
import { GetFolderTreeTool } from './agent/tools/get-folder-tree';
import { SearchVaultTool } from './agent/tools/search-vault';
import { GetActiveNoteTool } from './agent/tools/get-active-note';
import { FindInNoteTool } from './agent/tools/find-in-note';
import { InsertAtCursorTool } from './agent/tools/insert-at-cursor';
import { ReplaceSelectionTool } from './agent/tools/replace-selection';
import { ReadImageTool } from './agent/tools/read-image';
import { FetchUrlTool } from './agent/tools/fetch-url';
import { SaveMemoryTool } from './agent/tools/save-memory';
import { RecallMemoryTool } from './agent/tools/recall-memory';
import { ForgetMemoryTool } from './agent/tools/forget-memory';
import { GrantPermissionTool } from './agent/tools/grant-permission';
import { GetStyleProfileTool } from './agent/tools/get-style-profile';
import { ListSkillsTool } from './agent/tools/list-skills';
import { ReadSkillTool } from './agent/tools/read-skill';
import { SearchSkillsTool } from './agent/tools/search-skills';
import { ListFileHistoryTool } from './agent/tools/list-file-history';
import { RestoreFileVersionTool } from './agent/tools/restore-file-version';
import { QueryFetchTool } from './agent/tools/query-fetch';
import { ListFetchesTool } from './agent/tools/list-fetches';
import { SkillLoader } from './skills/loader';
import { McpManager } from './mcp/manager';
import { McpToolAdapter } from './mcp/tool-adapter';
import { FetchCache } from './agent/fetch-cache';
import { ChatView, CHAT_VIEW_TYPE, type ChatViewDeps } from './ui/chat-view';
import { LLMSettingsTab } from './ui/settings-tab';
import { StatusBarManager } from './ui/status-bar';
import { createInlineSuggestExtension } from './ui/inline-suggest';

interface PluginData {
  settings: LLMAssistantSettings;
  threads: unknown[];
  activeThreadId: string;
  memoryEntries: unknown[];
  styleProfile: unknown | null;
}

export default class LLMAssistantPlugin extends Plugin {
  settings!: LLMAssistantSettings;
  provider: LLMProvider | null = null;
  availableModels: import('./types').LLMModel[] = [];
  availableEmbedModels: import('./types').LLMModel[] = [];
  statusBar!: StatusBarManager;

  vectorStore!: VectorStore;
  embedProvider!: EmbeddingProvider;
  indexer!: VaultIndexer;

  permissionStore!: PermissionStore;
  permissionManager!: PermissionManager;
  approvalQueue!: ApprovalQueue;

  conversationMemory!: ConversationMemory;
  userMemory!: UserMemory;
  styleProfileAnalyzer!: StyleProfileAnalyzer;
  contextBuilder!: ContextBuilder;
  toolExecutor!: ToolExecutor;
  skillLoader!: SkillLoader;
  vaultCheckpoint!: VaultCheckpoint;
  mcpManager!: McpManager;
  fetchCache!: FetchCache;

  private stopIndexerWatcher: (() => void) | null = null;
  private pluginData: PluginData | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    // Migrate stale embedding model name from older versions
    if (this.settings.embeddingModel === 'nomic-embed-text') {
      this.settings.embeddingModel = 'text-embedding-nomic-embed-text-v1.5';
      await this.saveSettings();
    }
    setLocale(this.settings.uiLanguage);

    this.statusBar = new StatusBarManager(this);

    // Permission system
    this.permissionStore = new PermissionStore(async perms => {
      this.settings.folderPermissions = perms;
      await this.saveSettings();
    });
    this.permissionStore.load(this.settings.folderPermissions);
    this.permissionManager = new PermissionManager(this.permissionStore);
    this.approvalQueue = new ApprovalQueue();
    this.approvalQueue.setModalFactory((op, resolve) => {
      this.statusBar.setPendingApproval();
      const modal = new ApprovalModal(this.app, op, result => {
        this.statusBar.clear();
        resolve(result);
      });
      modal.open();
    });

    // Approval events
    document.addEventListener('llm-approve-all', () => this.approvalQueue.approveAll());
    document.addEventListener('llm-reject-all', () => this.approvalQueue.rejectAllPending());
    document.addEventListener('llm-permanent-grant', ((e: CustomEvent<{ path: string }>) => {
      const path = e.detail.path;
      this.permissionStore.add({ pattern: path, readMode: 'auto', writeMode: 'auto', deleteMode: 'ask-all' });
    }) as EventListener);

    // RAG
    this.vectorStore = new VectorStore();
    await this.vectorStore.init();
    this.embedProvider = new EmbeddingProvider(null, this.settings.embeddingModel);

    this.indexer = new VaultIndexer(this.vectorStore, this.embedProvider, this.settings.chunkSize, this.settings.chunkOverlap);
    this.indexer.onProgress = (current, total) => this.statusBar.setIndexing(current, total);
    this.indexer.onComplete = total => this.statusBar.setIndexed(total);

    // Memory
    const pluginData = await this.loadData() as PluginData | null;
    this.conversationMemory = new ConversationMemory(() => this.savePluginData());
    this.userMemory = new UserMemory(() => this.savePluginData());
    this.styleProfileAnalyzer = new StyleProfileAnalyzer(() => this.savePluginData());

    if (pluginData) {
      this.conversationMemory.load(
        (pluginData.threads ?? []) as Parameters<ConversationMemory['load']>[0],
        pluginData.activeThreadId ?? '',
      );
      this.userMemory.load((pluginData.memoryEntries ?? []) as Parameters<UserMemory['load']>[0]);
      this.styleProfileAnalyzer.load((pluginData.styleProfile ?? null) as Parameters<StyleProfileAnalyzer['load']>[0]);
    } else {
      this.conversationMemory.createThread();
    }

    this.contextBuilder = new ContextBuilder();

    // Tool executor (with vault checkpoint support)
    this.vaultCheckpoint = new VaultCheckpoint(this.app);
    this.fetchCache = new FetchCache();
    this.toolExecutor = new ToolExecutor(this.vaultCheckpoint);

    // Skills: bootstrap default skills on first run
    const skillsDir = this.settings.skillsDirectory.trim() || SkillLoader.defaultDir();
    this.skillLoader = new SkillLoader(skillsDir);
    if (this.settings.skillsEnabled) {
      try {
        const { created } = await this.skillLoader.bootstrap();
        if (created > 0) {
          new Notice(`Sage: ${created} varsayılan beceri yüklendi.`);
        }
      } catch (e) {
        console.warn('[Sage] Skill bootstrap failed:', e);
      }
    }
    this.registerTools();

    // ── MCP servers ──────────────────────────────────────────────────
    this.mcpManager = new McpManager();
    this.mcpManager.loadDisabledTools(this.settings.mcpDisabledTools ?? []);
    this.mcpManager.on('tools_changed', () => this.refreshMcpTools());
    this.mcpManager.on('state_changed', () => {
      // Persist disabled-tool list whenever state changes
      this.settings.mcpDisabledTools = this.mcpManager.getDisabledTools();
      void this.savePluginData();
    });
    if (this.settings.mcpEnabled) {
      void this.mcpManager.syncConfig(this.settings.mcpServers ?? {});
    }

    // Chat view
    this.registerView(CHAT_VIEW_TYPE, leaf => new ChatView(leaf, this.buildChatViewDeps()));

    this.addRibbonIcon('bot', t('chatPanel'), () => this.openChatView());

    this.addSettingTab(new LLMSettingsTab(this.app, this));

    // Commands
    this.addCommand({
      id: 'open-chat',
      name: t('chatPanel'),
      callback: () => this.openChatView(),
    });

    this.addCommand({
      id: 'send-selection-to-chat',
      name: t('contextMenu_explain'),
      editorCallback: (editor) => {
        const sel = editor.getSelection();
        if (sel) this.sendSelectionToChat(sel, 'explain');
      },
    });

    // Inline suggest
    if (this.settings.inlineSuggestEnabled) {
      this.registerEditorExtension(
        createInlineSuggestExtension(
          (ctx) => this.getInlineSuggestion(ctx),
          this.settings.inlineSuggestShortcut,
        )
      );
    }

    // Editor context menu
    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, editor) => {
        const selection = editor.getSelection();
        if (!selection) return;

        menu.addSeparator();
        menu.addItem(item => item.setTitle(t('contextMenu_fix')).setIcon('pencil')
          .onClick(() => this.handleContextMenuAction(selection, 'fix', editor)));
        menu.addItem(item => item.setTitle(t('contextMenu_explain')).setIcon('help-circle')
          .onClick(() => this.sendSelectionToChat(selection, 'explain')));
        menu.addItem(item => item.setTitle(t('contextMenu_rewrite')).setIcon('refresh-cw')
          .onClick(() => this.handleContextMenuAction(selection, 'rewrite', editor)));
        menu.addItem(item => item.setTitle(t('contextMenu_expand')).setIcon('maximize')
          .onClick(() => this.handleContextMenuAction(selection, 'expand', editor)));
        menu.addItem(item => item.setTitle(t('contextMenu_translate')).setIcon('languages')
          .onClick(() => this.handleContextMenuAction(selection, 'translate', editor)));
      })
    );

    // Vault watcher for style profile
    this.registerEvent(
      this.app.vault.on('modify', () => {
        if (this.settings.adaptiveLearningEnabled) {
          // Debounced via style profile internally
        }
      })
    );

    // Detect backend after layout ready
    this.app.workspace.onLayoutReady(async () => {
      await this.detectBackend();
      // Index in background after 3 seconds
      setTimeout(() => this.startIndexing(), 3000);
    });
  }

  async onunload(): Promise<void> {
    this.stopIndexerWatcher?.();
    await this.mcpManager?.shutdownAll();
    await this.savePluginData();
  }

  private refreshMcpTools(): void {
    if (!this.toolExecutor || !this.mcpManager) return;
    const tools = this.mcpManager.getAllEnabledTools();
    const adapters = tools.map(t => new McpToolAdapter(t));
    this.toolExecutor.replaceByPrefix('mcp__', adapters);
  }

  /** Public — called from settings UI after config changes */
  async applyMcpConfig(): Promise<void> {
    if (!this.mcpManager) return;
    this.mcpManager.loadDisabledTools(this.settings.mcpDisabledTools ?? []);
    if (this.settings.mcpEnabled) {
      await this.mcpManager.syncConfig(this.settings.mcpServers ?? {});
    } else {
      await this.mcpManager.shutdownAll();
      this.refreshMcpTools();
    }
  }

  private registerTools(): void {
    const toolContext = this.buildToolContext();
    const tools: Parameters<ToolExecutor['register']>[0][] = [
      new ReadNoteTool(),
      new WriteNoteTool(),
      new CreateNoteTool(),
      new AppendNoteTool(),
      new DeleteNoteTool(),
      new MoveNoteTool(),
      new CreateFolderTool(),
      new RenameFolderTool(),
      new DeleteFolderTool(),
      new ListFolderTool(),
      new GetFolderTreeTool(),
      new SearchVaultTool(this.vectorStore, this.embedProvider),
      new GetActiveNoteTool(),
      new FindInNoteTool(),
      new InsertAtCursorTool(),
      new ReplaceSelectionTool(),
      new ReadImageTool(),
      new FetchUrlTool(),
      new SaveMemoryTool(),
      new RecallMemoryTool(),
      new ForgetMemoryTool(),
      new GrantPermissionTool(async (pattern, r, w, d) => {
        await this.permissionStore.add({ pattern, readMode: r, writeMode: w, deleteMode: d });
      }),
      new GetStyleProfileTool(),
      new ListSkillsTool(),
      new ReadSkillTool(),
      new SearchSkillsTool(),
      new ListFileHistoryTool(),
      new RestoreFileVersionTool(),
      new QueryFetchTool(),
      new ListFetchesTool(),
    ];
    tools.forEach(tool => this.toolExecutor.register(tool));
    void toolContext;
  }

  private buildToolContext(): ToolContext {
    return {
      app: this.app,
      permissionManager: this.permissionManager,
      approvalQueue: this.approvalQueue,
      userMemory: this.userMemory,
      styleProfile: this.styleProfileAnalyzer,
      provider: this.provider ?? undefined,
      settings: this.settings,
      skillLoader: this.skillLoader,
      vaultCheckpoint: this.vaultCheckpoint,
      mcpManager: this.mcpManager,
      fetchCache: this.fetchCache,
    };
  }

  private buildChatViewDeps(): ChatViewDeps {
    return {
      provider: this.provider,
      memory: this.conversationMemory,
      contextBuilder: this.contextBuilder,
      toolExecutor: this.toolExecutor,
      toolContext: this.buildToolContext(),
      vectorStore: this.vectorStore,
      embedProvider: this.embedProvider,
      settings: this.settings,
      onSettingsChange: () => this.refreshChatView(),
      onSaveSettings: () => this.saveSettings(),
    };
  }

  async detectBackend(): Promise<boolean> {
    this.provider = await BackendDetector.detect(this.settings);

    const dedicatedEmbedProvider = this.buildEmbedProvider();
    this.embedProvider.updateProvider(this.provider, this.settings.embeddingModel, dedicatedEmbedProvider);

    if (this.provider) {
      await this.refreshModels();
      await this.refreshEmbedModels();
      this.statusBar.setConnected(this.settings.backend, this.settings.chatModel);
      this.refreshChatView();
      return true;
    } else {
      this.availableModels = [];
      this.availableEmbedModels = [];
      this.statusBar.setDisconnected();
      return false;
    }
  }

  async refreshEmbedModels(): Promise<void> {
    const s = this.settings;
    let provider: LLMProvider | null = null;
    if (s.embeddingBackend === 'same') {
      provider = this.provider;
    } else if (s.embeddingBackend === 'lmstudio') {
      provider = new LMStudioProvider(s.embeddingUrl || s.lmstudioUrl);
    } else {
      provider = new OllamaProvider(s.embeddingUrl || s.ollamaUrl);
    }
    if (!provider) return;
    const all = await provider.listModels().catch(() => []);
    // for 'same' backend, show all; for dedicated, show all from that backend
    this.availableEmbedModels = all;
  }

  private buildEmbedProvider(): LLMProvider | null {
    const s = this.settings;
    if (s.embeddingBackend === 'same') return null; // use chat provider
    if (s.embeddingBackend === 'lmstudio') {
      return new LMStudioProvider(s.embeddingUrl || s.lmstudioUrl);
    }
    if (s.embeddingBackend === 'ollama') {
      return new OllamaProvider(s.embeddingUrl || s.ollamaUrl);
    }
    return null;
  }

  async refreshModels(): Promise<void> {
    if (!this.provider) return;
    const models = await this.provider.listModels().catch(() => []);
    this.availableModels = models;
    if (models.length > 0 && !this.settings.chatModel) {
      // pick first non-embedding model as default
      const chatModel = models.find(m => !m.id.toLowerCase().includes('embed')) ?? models[0];
      this.settings.chatModel = chatModel.id;
      await this.saveSettings();
    }
  }

  async reindexVault(force = false): Promise<void> {
    await this.indexer.indexAll(this.app, force);
  }

  private async startIndexing(): Promise<void> {
    this.stopIndexerWatcher = this.indexer.startWatching(this.app);
    await this.indexer.indexAll(this.app, false);
  }

  async openChatView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(CHAT_VIEW_TYPE);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (leaf) {
      await leaf.setViewState({ type: CHAT_VIEW_TYPE, active: true });
      this.app.workspace.revealLeaf(leaf);
    }
  }

  private refreshChatView(): void {
    const leaves = this.app.workspace.getLeavesOfType(CHAT_VIEW_TYPE);
    for (const leaf of leaves) {
      const view = leaf.view as ChatView;
      view.updateDeps(this.buildChatViewDeps());
    }
  }

  private async getInlineSuggestion(contextText: string): Promise<string | null> {
    if (!this.provider || !this.settings.chatModel) return null;

    const maxLen = this.settings.inlineSuggestLength === 'short' ? 80 : this.settings.inlineSuggestLength === 'medium' ? 200 : 500;
    const prompt = `Aşağıdaki metnin devamını yaz. Sadece devam eden metni yaz, açıklama ekleme. Maksimum ${maxLen} karakter:\n\n${contextText}`;

    let suggestion = '';
    await new Promise<void>(resolve => {
      this.provider!.chat(
        [{ id: 'u', role: 'user', content: prompt, timestamp: Date.now() }],
        this.settings.chatModel,
        [],
        {
          onChunk: chunk => { suggestion += chunk; },
          onDone: resolve,
          onError: () => resolve(),
        },
        AbortSignal.timeout(10000),
        0.7,
        150,
      );
    });

    return suggestion.slice(0, maxLen) || null;
  }

  private async handleContextMenuAction(
    selection: string,
    action: 'fix' | 'rewrite' | 'expand' | 'translate',
    editor: Editor,
  ): Promise<void> {
    if (!this.provider || !this.settings.chatModel) {
      new Notice(t('noBackendConnected'));
      return;
    }

    const prompts: Record<string, string> = {
      fix: `Aşağıdaki metindeki yazım ve dilbilgisi hatalarını düzelt. Sadece düzeltilmiş metni döndür:\n\n${selection}`,
      rewrite: `Aşağıdaki metni daha akıcı ve profesyonel bir şekilde yeniden yaz. Sadece yeniden yazılmış metni döndür:\n\n${selection}`,
      expand: `Aşağıdaki metni genişlet ve detaylandır:\n\n${selection}`,
      translate: `Aşağıdaki metni ${this.settings.llmLanguage === 'tr' ? 'Türkçeye' : 'İngilizceye'} çevir. Sadece çeviriyi döndür:\n\n${selection}`,
    };

    let result = '';
    const abort = new AbortController();
    const n = new Notice('İşleniyor...', 0);

    await this.provider.chat(
      [{ id: 'u', role: 'user', content: prompts[action], timestamp: Date.now() }],
      this.settings.chatModel,
      [],
      {
        onChunk: chunk => { result += chunk; },
        onDone: () => {
          n.hide();
          const approved = confirm(`Değişiklik önizlemesi:\n\n${result.slice(0, 300)}...\n\nOnayla?`);
          if (approved) editor.replaceSelection(result);
        },
        onError: err => { n.hide(); new Notice(`Hata: ${err}`); },
      },
      abort.signal,
      this.settings.temperature,
      this.settings.maxTokens,
    );
  }

  private sendSelectionToChat(text: string, _action: string): void {
    this.openChatView().then(() => {
      setTimeout(() => {
        const leaves = this.app.workspace.getLeavesOfType(CHAT_VIEW_TYPE);
        if (leaves[0]) {
          const view = leaves[0].view as ChatView;
          if (view.inputEl) {
            view.inputEl.value = text;
            view.inputEl.focus();
          }
        }
      }, 200);
    });
  }

  async loadSettings(): Promise<void> {
    const data = await this.loadData() as PluginData | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data?.settings ?? {});
    this.pluginData = data;
  }

  async saveSettings(): Promise<void> {
    await this.savePluginData();
  }

  async savePluginData(): Promise<void> {
    const memData = this.conversationMemory?.toJSON() ?? { threads: [], activeThreadId: '' };
    await this.saveData({
      settings: this.settings,
      threads: memData.threads,
      activeThreadId: memData.activeThreadId,
      memoryEntries: this.userMemory?.getAll() ?? [],
      styleProfile: this.styleProfileAnalyzer?.getProfile() ?? null,
    });
  }
}
