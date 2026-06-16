import { MarkdownRenderer, type App, type Component } from 'obsidian';
import type { ChatMessage } from '../types';
import { t } from '../i18n';

const TOOL_META: Record<string, { icon: string; label: string }> = {
  read_note:          { icon: '📄', label: 'Not oku' },
  read_image:         { icon: '🖼', label: 'Görsel oku' },
  write_note:         { icon: '✏️', label: 'Not yaz' },
  create_note:        { icon: '📝', label: 'Not oluştur' },
  append_note:        { icon: '➕', label: 'Nota ekle' },
  delete_note:        { icon: '🗑', label: 'Not sil' },
  move_note:          { icon: '↕️', label: 'Not taşı' },
  create_folder:      { icon: '📁', label: 'Klasör oluştur' },
  rename_folder:      { icon: '🏷', label: 'Klasör yeniden adlandır' },
  delete_folder:      { icon: '🗑', label: 'Klasör sil' },
  list_folder:        { icon: '📂', label: 'Klasör listele' },
  search_vault:       { icon: '🔍', label: "Vault'ta ara" },
  get_active_note:    { icon: '📌', label: 'Aktif not' },
  get_note_metadata:  { icon: 'ℹ️', label: 'Not meta' },
  insert_at_cursor:   { icon: '🖊', label: 'İmlece ekle' },
  replace_selection:  { icon: '🔄', label: 'Seçimi değiştir' },
  fetch_url:          { icon: '🌐', label: 'URL getir' },
  save_memory:        { icon: '🧠', label: 'Hafızaya kaydet' },
  recall_memory:      { icon: '🧠', label: 'Hafızadan al' },
  forget_memory:      { icon: '🗑', label: 'Hafızadan sil' },
  grant_permission:   { icon: '🔑', label: 'İzin ver' },
  get_style_profile:  { icon: '📊', label: 'Stil profili' },
};

function toolMeta(name: string): { icon: string; label: string } {
  return TOOL_META[name] ?? { icon: '⚙️', label: name };
}

function briefSummary(content: string): string {
  const first = content.split('\n')[0].slice(0, 80);
  return first.length < content.length ? first + '…' : first;
}

export function parseThinkingContent(raw: string): {
  thinking: string | null;
  response: string;
  inThink: boolean;
} {
  const S = '<think>', E = '</think>';
  if (!raw.startsWith(S)) return { thinking: null, response: raw, inThink: false };
  const endIdx = raw.indexOf(E);
  if (endIdx === -1) return { thinking: raw.slice(S.length), response: '', inThink: true };
  return {
    thinking: raw.slice(S.length, endIdx),
    response: raw.slice(endIdx + E.length).replace(/^\n+/, ''),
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

export class ChatMessageRenderer {
  /** Render a tool call block — loading state when result is null */
  static renderToolBlock(container: HTMLElement, name: string, argsJson: string, result: string | null): HTMLElement {
    const meta = toolMeta(name);
    const block = container.createEl('div', { cls: 'llm-tool-block' });

    const header = block.createEl('div', { cls: 'llm-tool-header' });
    header.createEl('span', { text: meta.icon, cls: 'llm-tool-icon' });
    header.createEl('span', { text: meta.label, cls: 'llm-tool-name' });

    const summaryEl = header.createEl('span', { cls: 'llm-tool-summary' });
    summaryEl.textContent = result ? briefSummary(result) : '…';

    const chevron = header.createEl('span', { text: '›', cls: 'llm-tool-chevron' });

    const body = block.createEl('div', { cls: 'llm-tool-body' });

    const argsStr = prettyArgs(argsJson);
    if (argsStr) {
      body.createEl('div', { text: 'Girdi', cls: 'llm-tool-section-label' });
      body.createEl('pre', { text: argsStr, cls: 'llm-tool-section-pre' });
    }

    const resultLabel = body.createEl('div', { text: 'Sonuç', cls: 'llm-tool-section-label' });
    const resultPre = body.createEl('pre', { cls: 'llm-tool-section-pre' });
    resultPre.textContent = result ?? '⟳ çalışıyor…';

    if (!result) {
      block.addClass('llm-tool-loading');
      resultLabel.style.display = 'none';
      resultPre.style.display = 'none';
    }

    header.addEventListener('click', () => {
      const isOpen = body.hasClass('open');
      body.toggleClass('open', !isOpen);
      chevron.toggleClass('open', !isOpen);
    });

    return block;
  }

  /** Update an existing tool block with the actual result */
  static updateToolBlock(block: HTMLElement, result: string): void {
    block.removeClass('llm-tool-loading');
    const summaryEl = block.querySelector('.llm-tool-summary') as HTMLElement | null;
    if (summaryEl) summaryEl.textContent = briefSummary(result);

    const body = block.querySelector('.llm-tool-body') as HTMLElement | null;
    if (!body) return;

    // Show result sections
    const labels = body.querySelectorAll('.llm-tool-section-label');
    const pres = body.querySelectorAll('.llm-tool-section-pre');
    labels.forEach(l => (l as HTMLElement).style.removeProperty('display'));
    pres.forEach((p, i) => {
      (p as HTMLElement).style.removeProperty('display');
      if (i === pres.length - 1) (p as HTMLElement).textContent = result;
    });
  }

  /** Create a streaming assistant container with optional thinking block */
  static createAssistantContainer(container: HTMLElement, showThinking: boolean): {
    el: HTMLElement;
    thinkEl: HTMLElement | null;
    thinkBody: HTMLElement | null;
    bubble: HTMLElement;
  } {
    const el = container.createEl('div', { cls: 'llm-message llm-message-assistant' });

    let thinkEl: HTMLElement | null = null;
    let thinkBody: HTMLElement | null = null;

    if (showThinking) {
      thinkEl = el.createEl('div', { cls: 'llm-think-block' });
      const thinkHeader = thinkEl.createEl('div', { cls: 'llm-think-header' });
      thinkHeader.createEl('span', { text: '💭', cls: 'llm-think-icon' });
      thinkHeader.createEl('span', { text: 'Düşünce', cls: 'llm-think-label' });
      const ch = thinkHeader.createEl('span', { text: '›', cls: 'llm-think-chevron' });
      thinkBody = thinkEl.createEl('div', { cls: 'llm-think-body' });
      thinkEl.style.display = 'none'; // hidden until we have content

      thinkHeader.addEventListener('click', () => {
        const open = thinkBody!.hasClass('open');
        thinkBody!.toggleClass('open', !open);
        ch.toggleClass('open', !open);
      });
    }

    const bubble = el.createEl('div', { cls: 'llm-bubble llm-streaming' });

    // Copy button (hidden until hover, filled in after streaming)
    const actions = el.createEl('div', { cls: 'llm-message-actions' });
    const copyBtn = actions.createEl('button', { text: 'Kopyala', cls: 'llm-action-btn' });
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(bubble.textContent ?? '');
    });

    return { el, thinkEl, thinkBody, bubble };
  }

  static updateThinking(thinkEl: HTMLElement | null, thinkBody: HTMLElement | null, thinking: string, inThink: boolean): void {
    if (!thinkEl || !thinkBody) return;
    thinkEl.style.display = '';
    thinkBody.textContent = thinking;
    // auto-open while still thinking, auto-close when done
    thinkBody.toggleClass('open', inThink);
    thinkEl.querySelector('.llm-think-chevron')?.toggleClass('open', inThink);
  }

  static render(
    container: HTMLElement,
    message: ChatMessage,
    app: App,
    component: Component,
  ): HTMLElement {
    // Tool message (from history — no args available, show result only)
    if (message.role === 'tool') {
      const content = typeof message.content === 'string' ? message.content : '';
      return ChatMessageRenderer.renderToolBlock(container, message.toolName ?? 'tool', '{}', content);
    }

    // Regular message
    const el = container.createEl('div', { cls: `llm-message llm-message-${message.role}` });
    const bubble = el.createEl('div', { cls: 'llm-bubble' });

    if (typeof message.content === 'string') {
      if (message.isStreaming) {
        bubble.textContent = message.content;
        bubble.addClass('llm-streaming');
      } else {
        MarkdownRenderer.render(app, message.content, bubble, '', component);
      }
    } else {
      for (const part of message.content) {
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
      const copyBtn = actions.createEl('button', { text: t('copyMessage'), cls: 'llm-action-btn' });
      copyBtn.addEventListener('click', async () => {
        const text = typeof message.content === 'string' ? message.content :
          message.content.filter(p => p.type === 'text').map(p => (p as { type: 'text'; text: string }).text).join('\n');
        await navigator.clipboard.writeText(text);
      });
    }

    return el;
  }

  static updateStreaming(el: HTMLElement, content: string): void {
    const bubble = el.querySelector('.llm-bubble') as HTMLElement | null;
    if (bubble) bubble.textContent = content;
  }

  static finalizeStreaming(el: HTMLElement, content: string, app: App, component: Component): void {
    const bubble = el.querySelector('.llm-bubble') as HTMLElement | null;
    if (bubble) {
      bubble.removeClass('llm-streaming');
      bubble.empty();
      MarkdownRenderer.render(app, content, bubble, '', component);
    }
  }
}
