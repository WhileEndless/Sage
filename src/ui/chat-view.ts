import { ItemView, WorkspaceLeaf, MarkdownView, MarkdownRenderer, Notice, Component } from 'obsidian';
import type { App } from 'obsidian';
import type { ChatMessage, ContentPart, LLMAssistantSettings } from '../types';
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
import { VisionHelper } from '../api/vision';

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
  private threadPopover: HTMLElement | null = null;
  private headerThreadLabel!: HTMLElement;

  private abortController: AbortController | null = null;
  private addToContextPaths: string[] = [];
  private includeActiveNote = false;
  private includeVision = false;
  private useRag = true;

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

    // ── Header ──────────────────────────────────────────────
    const header = root.createEl('div', { cls: 'llm-header' });

    const cbContainer = header.createEl('div', { cls: 'llm-header-context' });
    this.contextBar = new ContextBar(cbContainer);

    const headerActions = header.createEl('div', { cls: 'llm-header-actions' });

    // Thread name label (clickable → popover)
    this.headerThreadLabel = headerActions.createEl('button', {
      cls: 'llm-thread-label',
      attr: { title: 'Sohbet geçmişi' },
    });
    this.updateThreadLabel();
    this.headerThreadLabel.addEventListener('click', (e) => this.toggleThreadPopover(e));

    // New thread button
    const newBtn = headerActions.createEl('button', { text: '+', cls: 'llm-btn-icon', attr: { title: 'Yeni sohbet' } });
    newBtn.addEventListener('click', () => {
      this.deps.memory.createThread();
      this.updateThreadLabel();
      this.renderMessages();
    });

    // ── Messages ────────────────────────────────────────────
    this.messageContainer = root.createEl('div', { cls: 'llm-messages' });

    // ── Bottom bar ──────────────────────────────────────────
    const bottom = root.createEl('div', { cls: 'llm-bottom' });

    const toggleBar = bottom.createEl('div', { cls: 'llm-toggle-bar' });
    this.buildToggleBar(toggleBar);

    const inputWrap = bottom.createEl('div', { cls: 'llm-input-wrap' });
    this.inputEl = inputWrap.createEl('textarea', {
      cls: 'llm-input',
      attr: { placeholder: 'Mesajını yaz… (Enter: gönder, Shift+Enter: yeni satır)', rows: '3' },
    });
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });
    this.inputEl.addEventListener('input', () => this.updateTokenCount());

    this.tokenCountEl = inputWrap.createEl('div', { cls: 'llm-token-count' });
    this.updateTokenCount();

    const btnRow = inputWrap.createEl('div', { cls: 'llm-input-btns' });
    this.sendBtn = btnRow.createEl('button', { text: t('send'), cls: 'llm-btn-primary' });
    this.sendBtn.addEventListener('click', () => this.handleSend());
    this.stopBtn = btnRow.createEl('button', { text: t('stop'), cls: 'llm-btn-secondary' });
    this.stopBtn.style.display = 'none';
    this.stopBtn.addEventListener('click', () => this.stopStreaming());

    // close popover when clicking elsewhere
    document.addEventListener('click', this.closePopover);

    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.updateContextBar()));
    this.registerEvent(this.app.workspace.on('editor-change', () => this.updateContextBar()));
    this.updateContextBar();

    // Render messages after all elements are ready
    this.renderMessages();
  }

  private buildToggleBar(container: HTMLElement): void {
    const makeToggle = (label: string, initial: boolean, onChange: (v: boolean) => void) => {
      const btn = container.createEl('button', { text: label, cls: 'llm-toggle-btn' });
      if (initial) btn.addClass('llm-toggle-active');
      btn.addEventListener('click', () => {
        const active = btn.hasClass('llm-toggle-active');
        btn.toggleClass('llm-toggle-active', !active);
        onChange(!active);
      });
    };
    makeToggle('Not', false, v => { this.includeActiveNote = v; });
    makeToggle('Arama', true, v => { this.useRag = v; });
    makeToggle('Görsel', false, v => { this.includeVision = v; });
  }

  // ── Thread popover ─────────────────────────────────────
  private updateThreadLabel(): void {
    const name = this.deps.memory.getActiveThread().name;
    const truncated = name.length > 24 ? name.slice(0, 22) + '…' : name;
    this.headerThreadLabel.textContent = truncated;
  }

  private toggleThreadPopover(e: MouseEvent): void {
    e.stopPropagation();
    if (this.threadPopover) {
      this.closePopover();
      return;
    }
    const popover = document.body.createEl('div', { cls: 'llm-thread-popover' });
    this.threadPopover = popover;

    const threads = this.deps.memory.getAllThreads();
    const activeId = this.deps.memory.getActiveThreadId();

    for (const thread of threads) {
      const item = popover.createEl('div', {
        cls: `llm-popover-item${thread.id === activeId ? ' llm-popover-item-active' : ''}`,
      });
      const nameEl = item.createEl('span', { text: thread.name, cls: 'llm-popover-name' });
      nameEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.deps.memory.setActiveThread(thread.id);
        this.updateThreadLabel();
        this.renderMessages();
        this.closePopover();
      });

      if (threads.length > 1) {
        const del = item.createEl('button', { text: '×', cls: 'llm-popover-del', attr: { title: 'Sil' } });
        del.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.deps.memory.deleteThread(thread.id);
          this.updateThreadLabel();
          this.renderMessages();
          popover.remove();
          this.threadPopover = null;
          this.toggleThreadPopover(e);
        });
      }
    }

    // Position below the label button
    const rect = this.headerThreadLabel.getBoundingClientRect();
    popover.style.top = `${rect.bottom + 4}px`;
    popover.style.right = `${document.body.clientWidth - rect.right}px`;
  }

  private closePopover = () => {
    if (this.threadPopover) {
      this.threadPopover.remove();
      this.threadPopover = null;
    }
  };

  // ── Messages ───────────────────────────────────────────
  private renderMessages(): void {
    this.messageContainer.empty();
    const thread = this.deps.memory.getActiveThread();

    if (thread.messages.filter(m => m.role !== 'system').length === 0) {
      this.messageContainer.createEl('div', {
        cls: 'llm-empty-state',
        text: 'Merhaba! Sana nasıl yardımcı olabilirim?',
      });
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
          return acc + (m.content as import('../types').ContentPart[])
            .filter(p => p.type === 'text')
            .reduce((s, p) => s + ((p as { type: 'text'; text: string }).text?.length ?? 0), 0);
        }
        return acc;
      }, 0);
    const inputChars = this.inputEl?.value?.length ?? 0;
    const totalTokens = Math.round((historyChars + inputChars) / 3.5);
    const maxTokens = this.deps.settings.maxTokens;
    const ratio = totalTokens / maxTokens;

    let colorClass = 'llm-token-green';
    if (ratio >= 0.95) colorClass = 'llm-token-red';
    else if (ratio >= 0.80) colorClass = 'llm-token-yellow';

    this.tokenCountEl.textContent = `~${totalTokens.toLocaleString()} token`;
    this.tokenCountEl.className = `llm-token-count ${colorClass}`;
  }

  // ── Send ───────────────────────────────────────────────
  private async handleSend(): Promise<void> {
    const text = this.inputEl.value.trim();
    if (!text) return;
    if (!this.deps.provider) { new Notice(t('noBackendConnected')); return; }
    if (!this.deps.settings.chatModel) { new Notice(t('noModelSelected')); return; }

    this.inputEl.value = '';
    this.updateTokenCount();
    // remove empty state if present
    this.messageContainer.querySelector('.llm-empty-state')?.remove();

    const contentParts: ContentPart[] = [{ type: 'text', text }];

    if (this.includeActiveNote) {
      const file = this.app.workspace.getActiveFile();
      if (file) {
        const noteContent = await this.app.vault.cachedRead(file);
        contentParts.push({ type: 'text', text: `\n\n[${file.name}]\n${noteContent}` });

        if (this.includeVision) {
          const imagePaths = VisionHelper.extractImagePaths(noteContent, this.app, file);
          for (const imgPath of imagePaths.slice(0, 3)) {
            const b64 = await VisionHelper.noteImageToBase64(this.app, imgPath);
            if (b64) contentParts.push({ type: 'image_url', image_url: { url: b64 } });
          }
        }
      }
    }

    for (const path of this.addToContextPaths) {
      try {
        const f = this.app.vault.getAbstractFileByPath(path);
        if (f && !('children' in f)) {
          const c = await this.app.vault.cachedRead(f as Parameters<typeof this.app.vault.cachedRead>[0]);
          contentParts.push({ type: 'text', text: `\n\n[${path}]\n${c}` });
        }
      } catch { /* skip */ }
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: contentParts.length === 1 ? text : contentParts,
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

    const systemPrompt = contextBuilder.buildSystemPrompt(settings, memEntries, styleHints, activeFile, cursorInfo);

    let ragContext = '';
    if (this.useRag && settings.ragEnabled) {
      const thread = memory.getActiveThread();
      const lastUserMsg = [...thread.messages].reverse().find(m => m.role === 'user');
      const queryText = typeof lastUserMsg?.content === 'string'
        ? lastUserMsg.content
        : (lastUserMsg?.content as ContentPart[])?.find(p => p.type === 'text')?.['text' as keyof ContentPart] as string ?? '';

      if (queryText) {
        const chunks = await vectorStore.getChunksWithEmbeddings();
        const { embeddings } = await embedProvider.embed([queryText]);
        const results = embeddings[0]?.length
          ? VectorSearch.search(embeddings[0], chunks, settings.ragTopK)
          : VectorSearch.tfidfSearch(queryText, chunks, settings.ragTopK);
        ragContext = contextBuilder.buildRAGContext(results);
      }
    }

    const systemMessages: ChatMessage[] = [{
      id: 'system',
      role: 'system',
      content: ragContext ? `${systemPrompt}\n\n${ragContext}` : systemPrompt,
      timestamp: Date.now(),
    }];

    const thread = memory.getActiveThread();
    const historyMessages = thread.messages.filter(m => m.role !== 'system');
    const allMessages = contextBuilder.trimMessages(
      [...systemMessages, ...historyMessages],
      settings.maxTokens * 2,
    );

    // Loading indicator (removed once first token arrives)
    const loadingEl = this.messageContainer.createEl('div', { cls: 'llm-loading-dots' });
    loadingEl.createEl('span'); loadingEl.createEl('span'); loadingEl.createEl('span');
    this.scrollToBottom();

    const { el: msgEl, thinkEl, thinkBody, bubble } =
      ChatMessageRenderer.createAssistantContainer(this.messageContainer, settings.showThinking);
    let msgElInserted = false;

    let accRaw = '';
    let firstChunk = true;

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
            this.messageContainer.appendChild(msgEl);
            msgElInserted = true;
          }
          accRaw += chunk;
          const { thinking, response, inThink } = parseThinkingContent(accRaw);
          if (thinking !== null) {
            ChatMessageRenderer.updateThinking(thinkEl, thinkBody, thinking, inThink);
            bubble.textContent = response || '';
          } else {
            bubble.textContent = accRaw;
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
    );

    loadingEl.remove();
    if (!msgElInserted && (accRaw || pendingToolCalls.size === 0)) {
      this.messageContainer.appendChild(msgEl);
    }

    const { thinking: finalThink, response: finalResponse } = parseThinkingContent(accRaw);
    const finalContent = finalThink !== null ? finalResponse : accRaw;

    if (finalContent) {
      bubble.removeClass('llm-streaming');
      bubble.empty();
      MarkdownRenderer.render(this.app, finalContent, bubble, '', this.component);
    } else {
      // Pure tool-call response — hide empty bubble
      msgEl.style.display = 'none';
    }

    if (finalThink !== null && thinkBody) {
      ChatMessageRenderer.updateThinking(thinkEl, thinkBody, finalThink, false);
    }

    // ── Save assistant message WITH tool_calls (critical for LLM history) ──
    const toolCallsForMsg: import('../types').ToolCall[] = [...pendingToolCalls.entries()].map(([id, tc]) => ({
      id,
      type: 'function' as const,
      function: { name: tc.name, arguments: tc.args },
    }));

    const assistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: finalContent,
      toolCalls: toolCallsForMsg.length > 0 ? toolCallsForMsg : undefined,
      timestamp: Date.now(),
      isStreaming: false,
    };
    await memory.addMessage({ ...assistantMsg });

    // ── Execute tool calls, update DOM blocks ──
    if (pendingToolCalls.size > 0) {
      for (const [id, tc] of pendingToolCalls) {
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
  }

  stopStreaming(): void {
    this.abortController?.abort();
    this.abortController = null;
    this.sendBtn.style.display = '';
    this.stopBtn.style.display = 'none';
  }

  async onClose(): Promise<void> {
    this.stopStreaming();
    this.closePopover();
    document.removeEventListener('click', this.closePopover);
    this.component.unload();
  }

  updateDeps(deps: Partial<ChatViewDeps>): void {
    Object.assign(this.deps, deps);
  }
}
