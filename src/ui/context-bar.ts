import type { TFile } from 'obsidian';
import { setIcon } from 'obsidian';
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
      this.container.createEl('span', { text: t('noActiveFile'), cls: 'llm-context-empty-chip' });
      return;
    }

    const mtime = new Date(file.stat.mtime).toLocaleString('tr-TR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });

    const chip = this.container.createEl('div', { cls: 'llm-context-chip' });
    chip.setAttribute('title', mtime);

    const iconSpan = chip.createEl('span', { cls: 'llm-context-chip-icon' });
    setIcon(iconSpan, 'file-text');
    chip.createEl('span', { text: file.name, cls: 'llm-context-chip-name' });
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
