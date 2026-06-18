import { ItemView, WorkspaceLeaf, MarkdownView, MarkdownRenderer, Notice, Component, setIcon, TFile } from 'obsidian';
import { PromptModal } from './prompt-modal';
import type { App } from 'obsidian';
import type { ChatMessage, ChatThread, ContentPart, TextPart, LLMAssistantSettings } from '../types';
import { t } from '../i18n';
import { ContextBar } from './context-bar';
import { ChatMessageRenderer, parseThinkingContent } from './chat-message';
import type { LLMProvider } from '../api/base';
import type { ConversationMemory } from '../agent/memory';
import type { ContextBuilder } from '../agent/context-builder';
import type { ToolExecutor } from '../agent/tool-executor';
import type { ToolContext } from '../agent/tools/base-tool';
import type { VectorStore } from '../rag/vectorstore';
import type { EmbeddingProvider } from '../rag/embeddings';
import { VectorSearch } from '../rag/search';

export const CHAT_VIEW_TYPE = 'llm-assistant-chat';

export interface ChatViewDeps {
  provider: LLMProvider | null;
  memory: ConversationMemory;
  contextBuilder: ContextBuilder;
  toolExecutor: ToolExecutor;
  toolContext: ToolContext;
  vectorStore: VectorStore;
  embedProvider: EmbeddingProvider;
  settings: LLMAssistantSettings;
  onSettingsChange: () => void;
  onSaveSettings: () => Promise<void>;
}

export class ChatView extends ItemView {
  private deps: ChatViewDeps;
  private component: Component;

  private messageContainer!: HTMLElement;
  inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private stopBtn!: HTMLButtonElement;
  private contextBar!: ContextBar;
  private tokenCountEl!: HTMLElement;
  private streamingStatEl!: HTMLElement;
  private threadPanelEl: HTMLElement | null = null;
  private headerThreadLabel!: HTMLElement;
  private thinkBudgetPanelEl: HTMLElement | null = null;
  private budgetBtnLabelEl!: HTMLElement;
  private activeLoadingEl: HTMLElement | null = null;

  private abortController: AbortController | null = null;
  private useRag = true;
  private outsideClickHandler: ((e: MouseEvent) => void) | null = null;

  constructor(leaf: WorkspaceLeaf, deps: ChatViewDeps) {
    super(leaf);
    this.deps = deps;
    this.component = new Component();
  }

  getViewType(): string { return CHAT_VIEW_TYPE; }
  getDisplayText(): string { return t('chatPanel'); }
  getIcon(): string { return 'bot'; }

  async onOpen(): Promise<void> {
    this.component.load();
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass('llm-chat-root');

    // ── Thread panel (overlay) ─────────────────────────────────────────
    const threadPanel = root.createEl('div', { cls: 'llm-thread-panel' });
    this.threadPanelEl = threadPanel;

    // ── Thinking budget panel (small overlay) ──────────────────────────
    const budgetPanel = root.createEl('div', { cls: 'llm-budget-panel' });
    this.thinkBudgetPanelEl = budgetPanel;

    // ── Header ────────────────────────────────────────────────────────
    const header = root.createEl('div', { cls: 'llm-header' });

    const headerLeft = header.createEl('div', { cls: 'llm-header-left' });
    const cbContainer = headerLeft.createEl('div');
    this.contextBar = new ContextBar(cbContainer);

    const headerRight = header.createEl('div', { cls: 'llm-header-right' });

    // Context usage indicator (header, left of budget btn)
    const ctxWrap = headerRight.createEl('div', { cls: 'llm-ctx-wrap' });
    const ctxBarOuter = ctxWrap.createEl('div', { cls: 'llm-ctx-bar' });
    ctxBarOuter.createEl('div', { cls: 'llm-ctx-bar-fill' });
    this.tokenCountEl = ctxWrap.createEl('div', {
      cls: 'llm-token-count',
      attr: { title: 'Tahmini bağlam token kullanımı' },
    });
    this.streamingStatEl = headerRight.createEl('div', { cls: 'llm-streaming-stat' });

    // Thinking budget button
    const budgetBtn = headerRight.createEl('button', {
      cls: 'llm-budget-btn',
      attr: { title: 'Düşünme bütçesi' },
    });
    const budgetIconEl = budgetBtn.createEl('span', { cls: 'llm-budget-btn-icon' });
    setIcon(budgetIconEl, 'brain');
    this.budgetBtnLabelEl = budgetBtn.createEl('span', { cls: 'llm-budget-btn-label' });
    const budgetChevron = budgetBtn.createEl('span', { cls: 'llm-budget-chevron' });
    setIcon(budgetChevron, 'chevron-down');
    this.updateBudgetLabel();
    budgetBtn.addEventListener('click', () => {
      const isOpen = this.thinkBudgetPanelEl?.hasClass('open');
      if (isOpen) {
        this.closeThinkBudgetPanel();
        budgetChevron.removeClass('open');
      } else {
        this.buildThinkBudgetPanel(budgetPanel);
        this.thinkBudgetPanelEl?.addClass('open');
        budgetChevron.addClass('open');
      }
    });

    // Thread selector button
    const threadBtn = headerRight.createEl('button', {
      cls: 'llm-thread-btn',
      attr: { title: 'Sohbet geçmişi' },
    });
    const threadBtnIconEl = threadBtn.createEl('span', { cls: 'llm-thread-btn-icon' });
    setIcon(threadBtnIconEl, 'messages-square');
    this.headerThreadLabel = threadBtn.createEl('span', { cls: 'llm-thread-btn-label' });
    const threadBtnChevron = threadBtn.createEl('span', { cls: 'llm-thread-btn-chevron' });
    setIcon(threadBtnChevron, 'chevron-down');
    this.updateThreadLabel();
    threadBtn.addEventListener('click', () => {
      const isOpen = this.threadPanelEl?.hasClass('open');
      if (isOpen) {
        this.closeThreadPanel();
        threadBtnChevron.removeClass('open');
      } else {
        this.buildThreadPanel(threadPanel);
        this.threadPanelEl?.addClass('open');
        threadBtnChevron.addClass('open');
      }
    });

    // New conversation button
    const newBtn = headerRight.createEl('button', {
      cls: 'llm-btn-ghost',
      attr: { title: 'Yeni sohbet' },
    });
    setIcon(newBtn, 'square-pen');
    newBtn.addEventListener('click', () => {
      this.deps.memory.createThread();
      this.updateThreadLabel();
      this.renderMessages();
      if (this.threadPanelEl?.hasClass('open')) {
        this.buildThreadPanel(this.threadPanelEl);
      }
    });

    // ── Messages ──────────────────────────────────────────────────────
    this.messageContainer = root.createEl('div', { cls: 'llm-messages' });

    // ── Bottom bar ────────────────────────────────────────────────────
    const bottom = root.createEl('div', { cls: 'llm-bottom' });
    const inputWrap = bottom.createEl('div', { cls: 'llm-input-wrap' });

    this.inputEl = inputWrap.createEl('textarea', {
      cls: 'llm-input',
      attr: {
        placeholder: 'Mesajını yaz… (Enter: gönder  ·  Shift+Enter: yeni satır)',
        rows: '2',
      },
    });
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      } else if (e.key === 'Escape' && this.abortController) {
        e.preventDefault();
        this.stopStreaming();
      }
    });
    this.inputEl.addEventListener('input', () => {
      this.inputEl.style.height = 'auto';
      this.inputEl.style.height = `${Math.min(this.inputEl.scrollHeight, 180)}px`;
      this.updateTokenCount();
    });

    const inputFooter = inputWrap.createEl('div', { cls: 'llm-input-footer' });

    this.updateTokenCount();

    const btnRow = inputFooter.createEl('div', { cls: 'llm-input-btns' });

    // Only stop button — send via Enter key
    this.sendBtn = document.createElement('button'); // kept as field, unused in UI
    this.stopBtn = btnRow.createEl('button', { cls: 'llm-stop-btn', attr: { title: 'Durdur (Esc)' } });
    const stopIconEl = this.stopBtn.createEl('span');
    setIcon(stopIconEl, 'square');
    this.stopBtn.createEl('span', { text: 'Durdur' });
    this.stopBtn.style.display = 'none';
    this.stopBtn.addEventListener('click', () => this.stopStreaming());

    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.updateContextBar()));
    this.registerEvent(this.app.workspace.on('editor-change', () => this.updateContextBar()));
    this.updateContextBar();

    // Close panels when clicking outside
    this.outsideClickHandler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (this.threadPanelEl?.hasClass('open')) {
        const threadBtn = this.containerEl.querySelector('.llm-thread-btn');
        if (!this.threadPanelEl.contains(target) && !threadBtn?.contains(target)) {
          this.closeThreadPanel();
        }
      }
      if (this.thinkBudgetPanelEl?.hasClass('open')) {
        const bBtn = this.containerEl.querySelector('.llm-budget-btn');
        if (!this.thinkBudgetPanelEl.contains(target) && !bBtn?.contains(target)) {
          this.closeThinkBudgetPanel();
          this.containerEl.querySelector('.llm-budget-chevron')?.removeClass('open');
        }
      }
    };
    document.addEventListener('click', this.outsideClickHandler);

    this.renderMessages();
  }

  private buildToggleBar(container: HTMLElement): void {
    // Only RAG toggle — AI controls note/image access via tools
    const ragBtn = container.createEl('button', {
      cls: 'llm-toggle-btn' + (this.useRag ? ' llm-toggle-active' : ''),
      attr: { title: 'Vault genelinde ilgili notları otomatik ara ve bağlam olarak ekle' },
    });
    const ragIcon = ragBtn.createEl('span');
    setIcon(ragIcon, 'search');
    ragBtn.createEl('span', { text: 'Vault araması' });
    ragBtn.addEventListener('click', () => {
      this.useRag = !this.useRag;
      ragBtn.toggleClass('llm-toggle-active', this.useRag);
    });
  }

  // ── Thread panel ───────────────────────────────────────────────────

  private buildThreadPanel(panel: HTMLElement): void {
    panel.empty();

    const panelHeader = panel.createEl('div', { cls: 'llm-thread-panel-header' });
    panelHeader.createEl('span', { text: 'Sohbetler', cls: 'llm-thread-panel-title' });

    const headerBtns = panelHeader.createEl('div', { cls: 'llm-thread-panel-btns' });

    const exportBtn = headerBtns.createEl('button', { cls: 'llm-btn-ghost', attr: { title: 'Aktif sohbeti not olarak kaydet' } });
    setIcon(exportBtn, 'download');
    exportBtn.addEventListener('click', () => this.exportActiveThread());

    const closeBtn = headerBtns.createEl('button', { cls: 'llm-btn-ghost', attr: { title: 'Kapat' } });
    setIcon(closeBtn, 'x');
    closeBtn.addEventListener('click', () => this.closeThreadPanel());

    const list = panel.createEl('div', { cls: 'llm-thread-list' });
    const threads = this.deps.memory.getAllThreads();
    const activeId = this.deps.memory.getActiveThreadId();

    for (const thread of threads) {
      const item = list.createEl('div', { cls: 'llm-thread-item' });
      if (thread.id === activeId) item.addClass('active');

      const main = item.createEl('div', { cls: 'llm-thread-item-main' });
      const nameEl = main.createEl('div', { text: thread.name, cls: 'llm-thread-item-name' });

      const row = main.createEl('div', { cls: 'llm-thread-item-row' });

      const lastMsg = [...thread.messages].reverse().find(m => m.role === 'user' || m.role === 'assistant');
      if (lastMsg) {
        const rawPreview =
          typeof lastMsg.content === 'string'
            ? lastMsg.content
            : ((lastMsg.content as ContentPart[]).find(p => p.type === 'text') as TextPart | undefined)?.text ?? '';
        const preview = rawPreview.slice(0, 55);
        if (preview) {
          row.createEl('div', {
            text: preview + (rawPreview.length > 55 ? '…' : ''),
            cls: 'llm-thread-item-preview',
          });
        }
      }

      row.createEl('div', {
        text: this.formatThreadTime(new Date(thread.updatedAt)),
        cls: 'llm-thread-item-time',
      });

      main.addEventListener('click', () => {
        this.deps.memory.setActiveThread(thread.id);
        this.updateThreadLabel();
        this.renderMessages();
        this.closeThreadPanel();
      });

      const itemActions = item.createEl('div', { cls: 'llm-thread-item-actions' });

      // Rename button
      const renameBtn = itemActions.createEl('button', {
        cls: 'llm-thread-item-del',
        attr: { title: 'Yeniden adlandır' },
      });
      setIcon(renameBtn, 'pencil');
      renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        new PromptModal(
          this.app,
          'Sohbet adı',
          nameEl.textContent ?? thread.name,
          async (newName) => {
            if (!newName) return;
            await this.deps.memory.renameThread(thread.id, newName, { byUser: true });
            if (thread.id === this.deps.memory.getActiveThreadId()) this.updateThreadLabel();
            this.buildThreadPanel(panel);
          },
        ).open();
      });

      // Delete button
      if (threads.length > 1) {
        const del = itemActions.createEl('button', {
          cls: 'llm-thread-item-del',
          attr: { title: 'Sil' },
        });
        setIcon(del, 'trash-2');
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          this.deps.memory.deleteThread(thread.id);
          this.updateThreadLabel();
          this.renderMessages();
          this.buildThreadPanel(panel);
        });
      }
    }

    // New thread button
    const newBtn = list.createEl('button', { cls: 'llm-thread-new-btn' });
    const newIconEl = newBtn.createEl('span');
    setIcon(newIconEl, 'plus');
    newBtn.createEl('span', { text: 'Yeni sohbet' });
    newBtn.addEventListener('click', () => {
      this.deps.memory.createThread();
      this.updateThreadLabel();
      this.renderMessages();
      this.buildThreadPanel(panel);
      this.closeThreadPanel();
    });
  }

  private closeThreadPanel(): void {
    this.threadPanelEl?.removeClass('open');
    this.containerEl.querySelector('.llm-thread-btn-chevron')?.removeClass('open');
  }

  // ── Thinking budget panel ──────────────────────────────────────────

  private readonly BUDGET_OPTIONS = [
    { value: 0,     label: 'Otomatik', desc: 'Model karar verir' },
    { value: 2048,  label: 'Hızlı',    desc: '~2,048 token' },
    { value: 8192,  label: 'Normal',   desc: '~8,192 token' },
    { value: 32768, label: 'Derin',    desc: '~32,768 token' },
    { value: -1,    label: 'Kapalı',   desc: 'Düşünme devre dışı' },
  ];

  private buildThinkBudgetPanel(panel: HTMLElement): void {
    panel.empty();

    const ph = panel.createEl('div', { cls: 'llm-budget-panel-header' });
    ph.createEl('span', { text: 'Düşünme Bütçesi', cls: 'llm-budget-panel-title' });

    const list = panel.createEl('div', { cls: 'llm-budget-list' });
    const current = this.deps.settings.thinkingBudget;

    for (const opt of this.BUDGET_OPTIONS) {
      const item = list.createEl('div', { cls: 'llm-budget-option' });
      if (opt.value === current) item.addClass('active');

      const checkEl = item.createEl('span', { cls: 'llm-budget-check' });
      if (opt.value === current) setIcon(checkEl, 'check');

      const textEl = item.createEl('div', { cls: 'llm-budget-text' });
      textEl.createEl('span', { text: opt.label, cls: 'llm-budget-option-label' });
      textEl.createEl('span', { text: opt.desc, cls: 'llm-budget-option-desc' });

      item.addEventListener('click', async () => {
        this.deps.settings.thinkingBudget = opt.value;
        await this.deps.onSaveSettings();
        this.updateBudgetLabel();
        this.closeThinkBudgetPanel();
        this.containerEl.querySelector('.llm-budget-chevron')?.removeClass('open');
      });
    }
  }

  private closeThinkBudgetPanel(): void {
    this.thinkBudgetPanelEl?.removeClass('open');
  }

  private updateBudgetLabel(): void {
    if (!this.budgetBtnLabelEl) return;
    const budget = this.deps.settings.thinkingBudget;
    let label: string;
    if (budget === -1)  label = 'Kapalı';
    else if (budget === 0) label = 'Auto';
    else if (budget >= 1000) label = `${Math.round(budget / 1024)}k`;
    else label = String(budget);
    this.budgetBtnLabelEl.textContent = label;
  }

  private updateThreadLabel(): void {
    const name = this.deps.memory.getActiveThread().name;
    const truncated = name.length > 22 ? name.slice(0, 20) + '…' : name;
    this.headerThreadLabel.textContent = truncated;
  }

  private formatThreadTime(date: Date): string {
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const yesterday = new Date(now.getTime() - 86_400_000);
    const isYesterday = date.toDateString() === yesterday.toDateString();
    if (isToday) return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    if (isYesterday) return 'Dün';
    return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  }

  // ── Messages ───────────────────────────────────────────────────────

  private renderMessages(): void {
    this.messageContainer.empty();
    const thread = this.deps.memory.getActiveThread();

    if (thread.messages.filter(m => m.role !== 'system').length === 0) {
      const emptyEl = this.messageContainer.createEl('div', { cls: 'llm-empty-state' });
      const iconEl = emptyEl.createEl('div', { cls: 'llm-empty-icon' });
      setIcon(iconEl, 'bot');
      emptyEl.createEl('div', { text: 'Merhaba! Sana nasıl yardımcı olabilirim?', cls: 'llm-empty-text' });
      this.updateTokenCount();
      return;
    }

    for (const msg of thread.messages) {
      if (msg.role === 'system') continue;
      ChatMessageRenderer.render(this.messageContainer, msg, this.app, this.component);
    }
    this.scrollToBottom();
    this.updateTokenCount();
  }

  private scrollToBottom(): void {
    this.messageContainer.scrollTop = this.messageContainer.scrollHeight;
  }

  private updateContextBar(): void {
    const file = this.app.workspace.getActiveFile();
    this.contextBar.update(file);
  }

  private updateTokenCount(): void {
    if (!this.tokenCountEl) return;
    const thread = this.deps.memory.getActiveThread();
    const historyChars = thread.messages
      .filter(m => m.role !== 'system')
      .reduce((acc, m) => {
        if (typeof m.content === 'string') return acc + m.content.length;
        if (Array.isArray(m.content)) {
          return acc + (m.content as ContentPart[])
            .filter(p => p.type === 'text')
            .reduce((s, p) => s + ((p as TextPart).text?.length ?? 0), 0);
        }
        return acc;
      }, 0);
    const inputChars = this.inputEl?.value?.length ?? 0;
    const totalTokens = Math.round((historyChars + inputChars) / 3.5);
    const maxTokens = this.deps.settings.maxTokens;
    const ratio = totalTokens / maxTokens;

    let level: 'ok' | 'warn' | 'crit' = 'ok';
    if (ratio >= 0.95) level = 'crit';
    else if (ratio >= 0.80) level = 'warn';

    const pct = Math.min(999, Math.round(ratio * 100));
    const fmtK = (n: number) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n);

    this.tokenCountEl.empty();
    this.tokenCountEl.createSpan({ text: 'Context', cls: 'llm-ctx-label' });
    this.tokenCountEl.createSpan({ text: `${fmtK(totalTokens)} / ${fmtK(maxTokens)}` });
    this.tokenCountEl.createSpan({ text: `%${pct}`, cls: 'llm-ctx-pct' });

    const wrap = this.tokenCountEl.parentElement;
    if (wrap) {
      wrap.setAttribute(
        'title',
        `Bağlam kullanımı\n` +
        `${totalTokens.toLocaleString()} / ${maxTokens.toLocaleString()} token (%${pct})`,
      );
    }
    this.tokenCountEl.className = `llm-token-count llm-ctx-${level}`;

    const fill = this.containerEl.querySelector('.llm-ctx-bar-fill') as HTMLElement | null;
    if (fill) {
      fill.style.width = Math.min(100, ratio * 100) + '%';
      fill.dataset.level = level;
    }
  }

  // ── Send ───────────────────────────────────────────────────────────

  private async handleSend(): Promise<void> {
    const text = this.inputEl.value.trim();
    if (!text) return;
    if (!this.deps.provider) { new Notice(t('noBackendConnected')); return; }
    if (!this.deps.settings.chatModel) { new Notice(t('noModelSelected')); return; }

    this.inputEl.value = '';
    this.inputEl.style.height = '';
    this.updateTokenCount();
    this.messageContainer.querySelector('.llm-empty-state')?.remove();

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    await this.deps.memory.addMessage(userMsg);
    ChatMessageRenderer.render(this.messageContainer, userMsg, this.app, this.component);
    this.scrollToBottom();
    await this.runAssistantTurn();
  }

  private async runAssistantTurn(): Promise<void> {
    this.abortController = new AbortController();
    this.sendBtn.style.display = 'none';
    this.stopBtn.style.display = '';

    const { settings, contextBuilder, toolExecutor, toolContext, vectorStore, embedProvider, memory, provider } = this.deps;
    if (!provider) return;

    const memEntries = toolContext.userMemory.search();
    const styleHints = toolContext.styleProfile.getHintsForSystemPrompt();
    const activeFile = this.app.workspace.getActiveFile();
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const cursor = view?.editor?.getCursor();
    const cursorInfo = cursor ? `L${cursor.line + 1}:${cursor.ch + 1}` : '';

    // Load skills catalog (cached internally) for system prompt injection
    let skills: import('../skills/loader').SkillMeta[] = [];
    if (settings.skillsEnabled) {
      try { skills = await toolContext.skillLoader.list(); } catch { skills = []; }
    }

    const systemPrompt = contextBuilder.buildSystemPrompt(settings, memEntries, styleHints, activeFile, cursorInfo, skills);

    // ── Skill trigger detection — suggestion only, AI decides ──
    // We scan the latest user message for words matching any skill's `triggers`
    // list. When matches are found, we inject a SUGGESTION block listing which
    // skills look relevant and WHY (which trigger word fired). The LLM still
    // chooses whether to actually call read_skill and apply the instruction.
    let triggeredSkillBlock = '';
    if (settings.skillsEnabled) {
      try {
        const thread0 = memory.getActiveThread();
        const lastUser0 = [...thread0.messages].reverse().find(m => m.role === 'user');
        const userText =
          typeof lastUser0?.content === 'string'
            ? lastUser0.content
            : ((lastUser0?.content as ContentPart[])?.find(p => p.type === 'text') as TextPart | undefined)?.text ?? '';
        if (userText) {
          const matches = await toolContext.skillLoader.detectTriggers(userText);
          if (matches.length > 0) {
            const lines = matches.slice(0, 5).map(m => {
              const hits = m.matchedTriggers.map(t => `"${t}"`).join(', ');
              return `- **${m.skill.name}** — ${m.skill.description}\n  (tetikleyen: ${hits})`;
            });
            triggeredSkillBlock =
              `\n[Önerilen Skill'ler]\n` +
              `Kullanıcı mesajında bazı anahtar kelimeler tespit edildi. ` +
              `Aşağıdaki skill'ler bu göreve uygun OLABİLİR — değerlendir, ` +
              `gerekliyse read_skill(name="<ad>") ile yönergeyi yükle ve uygula. ` +
              `Eşleşme alakasızsa görmezden gel:\n\n` +
              lines.join('\n');
          }
        }
      } catch { /* non-fatal */ }
    }

    let ragContext = '';
    if (this.useRag && settings.ragEnabled) {
      const thread = memory.getActiveThread();
      const lastUserMsg = [...thread.messages].reverse().find(m => m.role === 'user');
      const queryText =
        typeof lastUserMsg?.content === 'string'
          ? lastUserMsg.content
          : ((lastUserMsg?.content as ContentPart[])?.find(p => p.type === 'text') as TextPart | undefined)?.text ?? '';

      if (queryText) {
        const chunks = await vectorStore.getChunksWithEmbeddings();
        const { embeddings } = await embedProvider.embed([queryText]);
        const results = embeddings[0]?.length
          ? VectorSearch.search(embeddings[0], queryText, chunks, settings.ragTopK)
          : VectorSearch.tfidfSearch(queryText, chunks, settings.ragTopK);
        ragContext = contextBuilder.buildRAGContext(results);
      }
    }

    const combinedSystem = [systemPrompt, ragContext, triggeredSkillBlock]
      .filter(Boolean)
      .join('\n\n');

    const systemMessages: ChatMessage[] = [{
      id: 'system',
      role: 'system',
      content: combinedSystem,
      timestamp: Date.now(),
    }];

    const thread = memory.getActiveThread();
    const historyMessages = thread.messages.filter(m => m.role !== 'system');
    let allMessages = contextBuilder.trimMessages(
      [...systemMessages, ...historyMessages],
      settings.maxTokens * 2,
    );

    // ── Trailing per-turn reminder ───────────────────────────────
    // Hidden system note inserted right before the last user message.
    // Carries thinking-budget hint + (when an action verb is detected
    // in the user's text) a HARD push to skip deliberation.
    const lastUserForReminder = [...allMessages].reverse().find(m => m.role === 'user');
    const lastUserText =
      typeof lastUserForReminder?.content === 'string'
        ? lastUserForReminder.content
        : ((lastUserForReminder?.content as ContentPart[])?.find(p => p.type === 'text') as TextPart | undefined)?.text ?? '';
    const reminderText = contextBuilder.buildTrailingReminder(settings, lastUserText);
    if (reminderText) {
      let lastUserIdx = -1;
      for (let i = allMessages.length - 1; i >= 0; i--) {
        if (allMessages[i].role === 'user') { lastUserIdx = i; break; }
      }
      const reminderMsg: ChatMessage = {
        id: 'reminder',
        role: 'system',
        content: reminderText,
        timestamp: Date.now(),
      };
      if (lastUserIdx >= 0) {
        allMessages = [
          ...allMessages.slice(0, lastUserIdx),
          reminderMsg,
          ...allMessages.slice(lastUserIdx),
        ];
      } else {
        allMessages = [...allMessages, reminderMsg];
      }
    }

    // Loading indicator (3 dots)
    const loadingEl = this.messageContainer.createEl('div', { cls: 'llm-loading' });
    loadingEl.createEl('span');
    loadingEl.createEl('span');
    loadingEl.createEl('span');
    this.activeLoadingEl = loadingEl;
    this.scrollToBottom();

    const { el: msgEl, thinkEl, thinkBody, bubble } =
      ChatMessageRenderer.createAssistantContainer(this.messageContainer, settings.showThinking);
    let msgElInserted = false;

    let accRaw = '';
    let firstChunk = true;

    // Token rate + thinking duration tracking
    let chunkCount = 0;
    const streamStart = Date.now();
    let thinkStartMs: number | null = null;
    let thinkEndMs: number | null = null;

    // Markdown render throttling
    let lastRender = 0;
    let pendingRenderText = '';
    let renderScheduled = false;
    const RENDER_INTERVAL_MS = 120;
    const renderMarkdown = (text: string) => {
      pendingRenderText = text;
      const now = Date.now();
      if (now - lastRender >= RENDER_INTERVAL_MS) {
        lastRender = now;
        bubble.empty();
        MarkdownRenderer.render(this.app, pendingRenderText, bubble, '', this.component);
      } else if (!renderScheduled) {
        renderScheduled = true;
        window.setTimeout(() => {
          renderScheduled = false;
          lastRender = Date.now();
          bubble.empty();
          MarkdownRenderer.render(this.app, pendingRenderText, bubble, '', this.component);
        }, RENDER_INTERVAL_MS - (now - lastRender));
      }
    };

    const tools = toolExecutor.getDefinitions();
    const pendingToolCalls: Map<string, { name: string; args: string }> = new Map();

    await provider.chat(
      allMessages,
      settings.chatModel,
      tools,
      {
        onChunk: (chunk) => {
          if (firstChunk) {
            firstChunk = false;
            loadingEl.remove();
            this.activeLoadingEl = null;
            this.messageContainer.appendChild(msgEl);
            msgElInserted = true;
          }
          chunkCount++;
          accRaw += chunk;

          // Update tok/s in footer
          const elapsed = (Date.now() - streamStart) / 1000;
          if (elapsed > 0.5 && this.streamingStatEl) {
            const tps = (chunkCount / elapsed).toFixed(0);
            this.streamingStatEl.textContent = `${tps} tok/s`;
          }

          const { thinking, response, inThink } = parseThinkingContent(accRaw);
          if (thinking !== null) {
            if (inThink && thinkStartMs === null)   thinkStartMs = Date.now();
            if (!inThink && thinkStartMs !== null && thinkEndMs === null) thinkEndMs = Date.now();
            ChatMessageRenderer.updateThinking(thinkEl, thinkBody, thinking, inThink);
            if (response) renderMarkdown(response);
          } else {
            renderMarkdown(accRaw);
          }
          this.scrollToBottom();
        },
        onToolCall: (tc) => {
          pendingToolCalls.set(tc.id, { name: tc.name, args: tc.args });
        },
        onDone: () => { /* handled below */ },
        onError: (err) => { new Notice(`${t('error')}: ${err}`); },
      },
      this.abortController.signal,
      settings.temperature,
      settings.maxTokens,
      settings.thinkingBudget,
    );

    // Clear loading if still present (e.g. aborted before first chunk)
    loadingEl.remove();
    this.activeLoadingEl = null;

    // Clear streaming stat
    if (this.streamingStatEl) this.streamingStatEl.textContent = '';

    if (!msgElInserted && (accRaw || pendingToolCalls.size === 0)) {
      this.messageContainer.appendChild(msgEl);
    }

    const { thinking: finalThink, response: finalResponse } = parseThinkingContent(accRaw);
    const finalContent = finalThink !== null ? finalResponse : accRaw;

    // Remove streaming state
    msgEl.removeClass('llm-is-streaming');

    if (finalContent) {
      bubble.removeClass('llm-streaming');
      bubble.empty();
      MarkdownRenderer.render(this.app, finalContent, bubble, '', this.component);
    } else if (finalThink) {
      // Tool call with thinking: hide the empty text bubble but keep the thinking block
      bubble.style.display = 'none';
    } else {
      // Pure tool call with no text and no thinking — hide the whole element
      msgEl.style.display = 'none';
    }

    if (finalThink !== null && thinkBody) {
      ChatMessageRenderer.updateThinking(thinkEl, thinkBody, finalThink, false);
    }

    // Calculate thinking duration and update header info
    const thinkingMs = (thinkStartMs !== null)
      ? (thinkEndMs ?? Date.now()) - thinkStartMs
      : undefined;

    if (finalThink?.trim() && thinkingMs !== undefined && thinkEl) {
      const infoEl = thinkEl.querySelector('.llm-think-info') as HTMLElement | null;
      if (infoEl) {
        const secs = (thinkingMs / 1000).toFixed(1);
        const tokens = Math.round(finalThink.length / 3.5);
        infoEl.textContent = `${secs}s · ~${tokens} tok`;
      }
    }

    const toolCallsForMsg: import('../types').ToolCall[] = [...pendingToolCalls.entries()].map(([id, tc]) => ({
      id,
      type: 'function' as const,
      function: { name: tc.name, arguments: tc.args },
    }));

    const assistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: finalContent,
      thinking: finalThink?.trim() || undefined,
      thinkingMs,
      toolCalls: toolCallsForMsg.length > 0 ? toolCallsForMsg : undefined,
      timestamp: Date.now(),
      isStreaming: false,
    };
    await memory.addMessage({ ...assistantMsg });

    if (pendingToolCalls.size > 0) {
      // Dedupe by (name, normalized-args) — Gemma 4 on LM Studio sometimes emits
      // the same tool call twice with different IDs (bug lmstudio #1756).
      const seen = new Set<string>();
      const dedupedEntries = [...pendingToolCalls.entries()].filter(([, tc]) => {
        let normArgs = tc.args;
        try { normArgs = JSON.stringify(JSON.parse(tc.args)); } catch { /* keep raw */ }
        const key = `${tc.name}::${normArgs}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      for (const [id, tc] of dedupedEntries) {
        const toolBlockEl = ChatMessageRenderer.renderToolBlock(
          this.messageContainer, tc.name, tc.args, null,
        );
        this.scrollToBottom();

        const result = await toolExecutor.execute(tc.name, tc.args, toolContext);
        ChatMessageRenderer.updateToolBlock(toolBlockEl, result);

        const toolMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'tool',
          content: result,
          toolCallId: id,
          toolName: tc.name,
          toolArgs: tc.args,
          timestamp: Date.now(),
        };
        await memory.addMessage(toolMsg);
      }
      await this.runAssistantTurn();
      return;
    }

    this.sendBtn.style.display = '';
    this.stopBtn.style.display = 'none';
    this.abortController = null;

    // Auto-rename thread after a few exchanges
    void this.tryAutoRename();
  }

  // ── Auto-rename ────────────────────────────────────────────────────

  private async tryAutoRename(): Promise<void> {
    const thread = this.deps.memory.getActiveThread();
    // Never overwrite user-set names
    if (thread.customName) return;
    // Already done once — never run again
    if (thread.autoRenamed) return;
    // Need at least 1 user message + 1 assistant reply
    const dialog = thread.messages.filter(m => m.role === 'user' || m.role === 'assistant');
    if (dialog.length < 2) return;

    const { provider, settings } = this.deps;
    if (!provider || !settings.chatModel) return;

    const recentMessages = dialog
      .slice(-4)
      .map(m => {
        const content =
          typeof m.content === 'string'
            ? m.content
            : ((m.content as ContentPart[]).find(p => p.type === 'text') as TextPart | undefined)?.text ?? '';
        return `${m.role === 'user' ? 'K' : 'A'}: ${content.slice(0, 120)}`;
      })
      .join('\n');

    if (!recentMessages.trim()) return;

    try {
      let name = '';
      const ctrl = new AbortController();
      await provider.chat(
        [
          {
            id: 'sys',
            role: 'system',
            content:
              'Sadece sohbet başlığı üret. Türkçe, 2-5 kelime, tırnak yok, ' +
              'açıklama yok, etiket yok. Sadece başlık metnini yaz. /no_think',
            timestamp: 0,
          },
          {
            id: 'usr',
            role: 'user',
            content: `Aşağıdaki sohbet için kısa bir Türkçe başlık üret. Sadece başlığı döndür:\n\n${recentMessages}`,
            timestamp: 0,
          },
        ],
        settings.chatModel,
        [],
        {
          onChunk: (chunk) => { name += chunk; },
          onDone: () => {},
          onError: () => {},
        },
        ctrl.signal,
        0.3,
        400, // bolca yer — reasoning modeller düşünüp sonra yazsa bile yetsin
        -1,  // thinking disabled (Qwen3 honors; others may ignore but harmless)
      );
      // Strip <think>...</think> blocks — only keep the actual response
      const { response: nameResponse } = parseThinkingContent(name.trim());
      name = nameResponse
        .trim()
        .replace(/^["'«»\s]+|["'«»\s]+$/g, '')
        .replace(/\n.*/s, '')
        .replace(/^(başlık|title)\s*[:\-]\s*/i, '')
        .slice(0, 50);
      if (name.length > 2) {
        await this.deps.memory.renameThread(thread.id, name, { auto: true });
        this.updateThreadLabel();
        if (this.threadPanelEl?.hasClass('open')) {
          this.buildThreadPanel(this.threadPanelEl);
        }
      }
      // If empty/short: do NOT mark as attempted — let next turn retry.
      // (Previous behavior killed all future attempts after one failure.)
    } catch {
      // Non-fatal
    }
  }

  // ── Stop ───────────────────────────────────────────────────────────

  stopStreaming(): void {
    this.abortController?.abort();
    this.abortController = null;
    this.sendBtn.style.display = '';
    this.stopBtn.style.display = 'none';

    // Clear loading indicator
    this.activeLoadingEl?.remove();
    this.activeLoadingEl = null;

    // Clear streaming stat
    if (this.streamingStatEl) this.streamingStatEl.textContent = '';

    // Remove streaming classes
    this.messageContainer.querySelectorAll('.llm-is-streaming').forEach(el => {
      el.removeClass('llm-is-streaming');
      el.querySelector('.llm-bubble')?.removeClass('llm-streaming');
    });
  }

  // ── Export ─────────────────────────────────────────────────────────

  private async exportActiveThread(): Promise<void> {
    const thread = this.deps.memory.getActiveThread();
    const md = this.threadToMarkdown(thread);
    const safeName = thread.name.replace(/[/\\?%*:|"<>]/g, '-').slice(0, 50);
    const path = `Sohbetler/${safeName}.md`;

    try {
      let folder = this.app.vault.getAbstractFileByPath('Sohbetler');
      if (!folder) await this.app.vault.createFolder('Sohbetler');

      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) {
        await this.app.vault.modify(existing, md);
      } else {
        await this.app.vault.create(path, md);
      }

      new Notice(`Sohbet kaydedildi: ${path}`);
      const file = this.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) {
        await this.app.workspace.getLeaf(false).openFile(file);
      }
    } catch {
      await navigator.clipboard.writeText(md);
      new Notice('Vault\'a kaydedilemedi — panoya kopyalandı');
    }
  }

  private threadToMarkdown(thread: ChatThread): string {
    const date = new Date(thread.createdAt).toLocaleDateString('tr-TR', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
    const msgCount = thread.messages.filter(m => m.role !== 'system').length;
    const lines: string[] = [
      `# ${thread.name}`,
      ``,
      `> Tarih: ${date} · ${msgCount} mesaj`,
      ``,
      `---`,
      ``,
    ];

    for (const msg of thread.messages) {
      if (msg.role === 'system' || msg.role === 'tool') continue;
      const time = new Date(msg.timestamp).toLocaleTimeString('tr-TR', {
        hour: '2-digit', minute: '2-digit',
      });
      const role = msg.role === 'user' ? '**Sen**' : '**Asistan**';
      const content =
        typeof msg.content === 'string'
          ? msg.content
          : (msg.content as ContentPart[])
              .filter(p => p.type === 'text')
              .map(p => (p as TextPart).text)
              .join('\n');

      lines.push(`### ${role} — ${time}`);
      lines.push('');
      if (msg.thinking) {
        lines.push(`<details><summary>Düşünce süreci</summary>\n\n${msg.thinking}\n\n</details>`);
        lines.push('');
      }
      lines.push(content);
      lines.push('');
      lines.push('---');
      lines.push('');
    }

    return lines.join('\n');
  }

  async onClose(): Promise<void> {
    this.stopStreaming();
    this.closeThreadPanel();
    if (this.outsideClickHandler) {
      document.removeEventListener('click', this.outsideClickHandler);
      this.outsideClickHandler = null;
    }
    this.component.unload();
  }

  updateDeps(deps: Partial<ChatViewDeps>): void {
    Object.assign(this.deps, deps);
  }
}
