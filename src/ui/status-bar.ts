import type { Plugin } from 'obsidian';
import { t } from '../i18n';

export class StatusBarManager {
  private el: HTMLElement;

  constructor(plugin: Plugin) {
    this.el = plugin.addStatusBarItem();
    this.el.addClass('llm-status-bar');
    this.setDisconnected();
  }

  setConnected(backend: string, model: string): void {
    this.el.removeClass('llm-status-disconnected', 'llm-status-indexing', 'llm-status-pending');
    this.el.addClass('llm-status-connected');
    this.el.textContent = `◉ ${backend}: ${model || t('noModelSelected')}`;
  }

  setDisconnected(): void {
    this.el.removeClass('llm-status-connected', 'llm-status-indexing', 'llm-status-pending');
    this.el.addClass('llm-status-disconnected');
    this.el.textContent = `○ ${t('disconnected')}`;
  }

  setIndexing(current: number, total: number): void {
    this.el.className = 'llm-status-bar llm-status-indexing';
    this.el.textContent = `⟳ ${t('indexing', { current, total })}`;
  }

  setIndexed(count: number): void {
    this.el.className = 'llm-status-bar llm-status-connected';
    this.el.textContent = `◉ ${t('indexed', { count })}`;
  }

  setPendingApproval(): void {
    this.el.className = 'llm-status-bar llm-status-pending';
    this.el.textContent = `⚠ ${t('pendingApproval')}`;
  }

  clear(): void {
    this.el.textContent = '';
    this.el.className = 'llm-status-bar';
  }
}
