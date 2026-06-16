import type { TFile } from 'obsidian';
import { t } from '../i18n';

export class ContextBar {
  private container: HTMLElement;

  constructor(parent: HTMLElement) {
    this.container = parent.createEl('div', { cls: 'llm-context-bar' });
    this.update(null);
  }

  update(file: TFile | null): void {
    this.container.empty();
    if (!file) {
      this.container.createEl('span', { text: t('noActiveFile'), cls: 'llm-context-empty' });
      return;
    }

    const mtime = new Date(file.stat.mtime).toLocaleString('tr-TR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const nameEl = this.container.createEl('span', { cls: 'llm-context-filename' });
    nameEl.textContent = `📎 ${file.name}`;
    nameEl.setAttribute('title', mtime);
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
