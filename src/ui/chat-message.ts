import { MarkdownRenderer, setIcon, type App, type Component } from 'obsidian';
import type { ChatMessage, ContentPart } from '../types';
import { t } from '../i18n';

const TOOL_ICONS: Record<string, string> = {
  read_note:         'file-text',
  read_image:        'image',
  write_note:        'pencil',
  create_note:       'file-plus',
  append_note:       'plus-circle',
  delete_note:       'file-x',
  move_note:         'move',
  create_folder:     'folder-plus',
  rename_folder:     'edit-3',
  delete_folder:     'folder-minus',
  list_folder:       'folder-open',
  search_vault:      'search',
  get_active_note:   'pin',
  get_note_metadata: 'info',
  insert_at_cursor:  'type',
  replace_selection: 'refresh-cw',
  fetch_url:         'globe',
  save_memory:       'brain',
  recall_memory:     'brain',
  forget_memory:     'eraser',
  grant_permission:  'key',
  get_style_profile: 'bar-chart-2',
};

const TOOL_LABELS: Record<string, string> = {
  read_note:         'Not oku',
  read_image:        'Görsel oku',
  write_note:        'Not yaz',
  create_note:       'Not oluştur',
  append_note:       'Nota ekle',
  delete_note:       'Not sil',
  move_note:         'Not taşı',
  create_folder:     'Klasör oluştur',
  rename_folder:     'Klasörü yeniden adlandır',
  delete_folder:     'Klasör sil',
  list_folder:       'Klasör listele',
  search_vault:      "Vault'ta ara",
  get_active_note:   'Aktif not',
  get_note_metadata: 'Not meta',
  insert_at_cursor:  'İmlece ekle',
  replace_selection: 'Seçimi değiştir',
  fetch_url:         'URL getir',
  save_memory:       'Hafızaya kaydet',
  recall_memory:     'Hafızadan al',
  forget_memory:     'Hafızadan sil',
  grant_permission:  'İzin ver',
  get_style_profile: 'Stil profili',
};

function toolIcon(name: string): string  { return TOOL_ICONS[name] ?? 'settings'; }
function toolLabel(name: string): string { return TOOL_LABELS[name] ?? name; }

function briefSummary(content: string): string {
  const first = content.split('\n')[0].slice(0, 72);
  return first.length < content.length ? first + '…' : first;
}

export function parseThinkingContent(raw: string): {
  thinking: string | null;
  response: string;
  inThink: boolean;
} {
  const S = '<think>', E = '</think>';
  const startIdx = raw.indexOf(S);
  if (startIdx === -1) return { thinking: null, response: raw, inThink: false };

  const beforeThink = raw.slice(0, startIdx);
  const endIdx = raw.indexOf(E, startIdx + S.length);

  if (endIdx === -1) {
    // Still inside thinking block
    return {
      thinking: raw.slice(startIdx + S.length),
      response: beforeThink,
      inThink: true,
    };
  }

  return {
    thinking: raw.slice(startIdx + S.length, endIdx),
    response: (beforeThink + raw.slice(endIdx + E.length)).replace(/^\n+/, ''),
    inThink: false,
  };
}

function prettyArgs(argsJson: string): string {
  try {
    const obj = JSON.parse(argsJson);
    return Object.entries(obj).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n');
  } catch {
    return argsJson;
  }
}

function buildThinkBlock(parent: HTMLElement, content: string, openByDefault = false): void {
  const thinkEl = parent.createEl('div', { cls: 'llm-think-block' });
  const thinkHeader = thinkEl.createEl('div', { cls: 'llm-think-header' });
  const iconEl = thinkHeader.createEl('span', { cls: 'llm-think-icon' });
  setIcon(iconEl, 'sparkles');
  thinkHeader.createEl('span', { text: 'Düşünce', cls: 'llm-think-label' });
  const ch = thinkHeader.createEl('span', { cls: 'llm-think-chevron' });
  setIcon(ch, 'chevron-right');
  const body = thinkEl.createEl('div', { cls: 'llm-think-body' });
  body.textContent = content;
  if (openByDefault) {
    body.addClass('open');
    ch.addClass('open');
  }
  thinkHeader.addEventListener('click', () => {
    const open = body.hasClass('open');
    body.toggleClass('open', !open);
    ch.toggleClass('open', !open);
  });
}

export class ChatMessageRenderer {
  static renderToolBlock(
    container: HTMLElement,
    name: string,
    argsJson: string,
    result: string | null,
  ): HTMLElement {
    const block = container.createEl('div', { cls: 'llm-tool-block' });
    if (result === null) block.addClass('llm-tool-loading');
    else block.addClass('llm-tool-done');

    const header = block.createEl('div', { cls: 'llm-tool-header' });
    header.createEl('span', { cls: 'llm-tool-status' });

    const iconEl = header.createEl('span', { cls: 'llm-tool-icon' });
    setIcon(iconEl, toolIcon(name));

    header.createEl('span', { text: toolLabel(name), cls: 'llm-tool-name' });

    const summaryEl = header.createEl('span', { cls: 'llm-tool-summary' });
    summaryEl.textContent = result ? briefSummary(result) : '';

    const chevronEl = header.createEl('span', { cls: 'llm-tool-chevron' });
    setIcon(chevronEl, 'chevron-right');

    const body = block.createEl('div', { cls: 'llm-tool-body' });

    const argsStr = prettyArgs(argsJson);
    if (argsStr) {
      body.createEl('div', { text: 'Girdi', cls: 'llm-tool-section-label' });
      body.createEl('pre', { text: argsStr, cls: 'llm-tool-section-pre' });
    }

    const resultLabel = body.createEl('div', { text: 'Sonuç', cls: 'llm-tool-section-label' });
    const resultPre = body.createEl('pre', { cls: 'llm-tool-section-pre' });
    resultPre.textContent = result ?? '';

    if (result === null) {
      resultLabel.style.display = 'none';
      resultPre.style.display = 'none';
    }

    header.addEventListener('click', () => {
      const isOpen = body.hasClass('open');
      body.toggleClass('open', !isOpen);
      chevronEl.toggleClass('open', !isOpen);
    });

    return block;
  }

  static updateToolBlock(block: HTMLElement, result: string): void {
    block.removeClass('llm-tool-loading');
    block.addClass('llm-tool-done');

    const summaryEl = block.querySelector('.llm-tool-summary') as HTMLElement | null;
    if (summaryEl) summaryEl.textContent = briefSummary(result);

    const body = block.querySelector('.llm-tool-body') as HTMLElement | null;
    if (!body) return;

    const labels = body.querySelectorAll('.llm-tool-section-label');
    const pres = body.querySelectorAll('.llm-tool-section-pre');
    labels.forEach(l => (l as HTMLElement).style.removeProperty('display'));
    pres.forEach((p, i) => {
      (p as HTMLElement).style.removeProperty('display');
      if (i === pres.length - 1) (p as HTMLElement).textContent = result;
    });
  }

  static createAssistantContainer(
    container: HTMLElement,
    _showThinking: boolean,
  ): {
    el: HTMLElement;
    thinkEl: HTMLElement | null;
    thinkBody: HTMLElement | null;
    bubble: HTMLElement;
  } {
    const el = container.createEl('div', { cls: 'llm-message llm-message-assistant llm-is-streaming' });

    // Always create thinking block (hidden until content arrives)
    const thinkEl = el.createEl('div', { cls: 'llm-think-block' });
    thinkEl.style.display = 'none';
    const thinkHeader = thinkEl.createEl('div', { cls: 'llm-think-header' });
    const thinkIconEl = thinkHeader.createEl('span', { cls: 'llm-think-icon' });
    setIcon(thinkIconEl, 'sparkles');
    thinkHeader.createEl('span', { text: 'Düşünce', cls: 'llm-think-label' });
    const ch = thinkHeader.createEl('span', { cls: 'llm-think-chevron' });
    setIcon(ch, 'chevron-right');
    const thinkBody = thinkEl.createEl('div', { cls: 'llm-think-body' });

    thinkHeader.addEventListener('click', () => {
      const open = thinkBody.hasClass('open');
      thinkBody.toggleClass('open', !open);
      ch.toggleClass('open', !open);
    });

    const bubble = el.createEl('div', { cls: 'llm-bubble llm-streaming' });

    const actions = el.createEl('div', { cls: 'llm-message-actions' });
    const copyBtn = actions.createEl('button', { cls: 'llm-action-btn' });
    const copyIcon = copyBtn.createEl('span');
    setIcon(copyIcon, 'copy');
    copyBtn.createEl('span', { text: 'Kopyala' });
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(bubble.textContent ?? '');
    });

    return { el, thinkEl, thinkBody, bubble };
  }

  static updateThinking(
    thinkEl: HTMLElement | null,
    thinkBody: HTMLElement | null,
    thinking: string,
    inThink: boolean,
  ): void {
    if (!thinkEl || !thinkBody) return;
    thinkEl.style.display = '';
    thinkBody.textContent = thinking;
    if (inThink) {
      // Open while actively generating thinking — keep open afterwards too
      thinkBody.addClass('open');
      thinkEl.querySelector('.llm-think-chevron')?.addClass('open');
      // Scroll thinking body to bottom so latest content is visible
      thinkBody.scrollTop = thinkBody.scrollHeight;
    }
    // When inThink=false (thinking finished): leave state as-is so user keeps reading
  }

  static render(
    container: HTMLElement,
    message: ChatMessage,
    app: App,
    component: Component,
  ): HTMLElement {
    if (message.role === 'tool') {
      const content = typeof message.content === 'string' ? message.content : '';
      return ChatMessageRenderer.renderToolBlock(container, message.toolName ?? 'tool', '{}', content);
    }

    const el = container.createEl('div', { cls: `llm-message llm-message-${message.role}` });

    // Thinking block for assistant messages (from history)
    if (message.role === 'assistant' && message.thinking) {
      buildThinkBlock(el, message.thinking, false);
    }

    const bubble = el.createEl('div', { cls: 'llm-bubble' });

    if (typeof message.content === 'string') {
      if (message.isStreaming) {
        bubble.textContent = message.content;
        bubble.addClass('llm-streaming');
        el.addClass('llm-is-streaming');
      } else {
        MarkdownRenderer.render(app, message.content, bubble, '', component);
      }
    } else {
      for (const part of message.content as ContentPart[]) {
        if (part.type === 'text') {
          const textEl = bubble.createEl('div');
          MarkdownRenderer.render(app, part.text, textEl, '', component);
        } else if (part.type === 'image_url') {
          const img = bubble.createEl('img', { cls: 'llm-inline-image' });
          img.src = part.image_url.url;
        }
      }
    }

    if (message.role === 'assistant') {
      const actions = el.createEl('div', { cls: 'llm-message-actions' });
      const copyBtn = actions.createEl('button', { cls: 'llm-action-btn' });
      const copyIcon = copyBtn.createEl('span');
      setIcon(copyIcon, 'copy');
      copyBtn.createEl('span', { text: t('copyMessage') });
      copyBtn.addEventListener('click', async () => {
        const text =
          typeof message.content === 'string'
            ? message.content
            : (message.content as ContentPart[])
                .filter(p => p.type === 'text')
                .map(p => (p as { type: 'text'; text: string }).text)
                .join('\n');
        await navigator.clipboard.writeText(text);
      });
    }

    if (message.role === 'user') {
      const actions = el.createEl('div', { cls: 'llm-message-actions' });
      actions.style.alignSelf = 'flex-end';
      const copyBtn = actions.createEl('button', { cls: 'llm-action-btn' });
      const copyIcon = copyBtn.createEl('span');
      setIcon(copyIcon, 'copy');
      copyBtn.createEl('span', { text: 'Kopyala' });
      copyBtn.addEventListener('click', async () => {
        const text =
          typeof message.content === 'string'
            ? message.content
            : (message.content as ContentPart[])
                .filter(p => p.type === 'text')
                .map(p => (p as { type: 'text'; text: string }).text)
                .join('\n');
        await navigator.clipboard.writeText(text);
      });
    }

    return el;
  }

  static finalizeStreaming(
    el: HTMLElement,
    content: string,
    app: App,
    component: Component,
  ): void {
    el.removeClass('llm-is-streaming');
    const bubble = el.querySelector('.llm-bubble') as HTMLElement | null;
    if (bubble) {
      bubble.removeClass('llm-streaming');
      bubble.empty();
      MarkdownRenderer.render(app, content, bubble, '', component);
    }
  }
}
