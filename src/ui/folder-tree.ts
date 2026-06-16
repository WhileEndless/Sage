import type { App, TFolder, TFile } from 'obsidian';
import { t } from '../i18n';

export class FolderTree {
  private container: HTMLElement;
  private collapsedFolders = new Set<string>();

  constructor(
    parent: HTMLElement,
    private app: App,
    private onAddToContext: (path: string) => void,
  ) {
    this.container = parent.createEl('div', { cls: 'llm-folder-tree' });
    this.render();
  }

  render(): void {
    this.container.empty();
    const root = this.app.vault.getRoot();
    this.renderFolder(root, this.container, 0);
  }

  private renderFolder(folder: TFolder, parent: HTMLElement, depth: number): void {
    const sorted = [...folder.children].sort((a, b) => {
      const aIsFolder = 'children' in a;
      const bIsFolder = 'children' in b;
      if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;
      return a.name.localeCompare(b.name, 'tr');
    });

    for (const child of sorted) {
      if ('children' in child) {
        const folderEl = parent.createEl('div', { cls: 'llm-tree-folder' });
        folderEl.style.paddingLeft = `${depth * 12}px`;
        const collapsed = this.collapsedFolders.has(child.path);

        const toggle = folderEl.createEl('span', { text: collapsed ? '▶' : '▼', cls: 'llm-tree-toggle' });
        folderEl.createEl('span', { text: `📁 ${child.name}`, cls: 'llm-tree-folder-name' });

        const childContainer = parent.createEl('div', { cls: 'llm-tree-children' });
        if (collapsed) childContainer.style.display = 'none';

        folderEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.collapsedFolders.has(child.path)) {
            this.collapsedFolders.delete(child.path);
            toggle.textContent = '▼';
            childContainer.style.display = '';
          } else {
            this.collapsedFolders.add(child.path);
            toggle.textContent = '▶';
            childContainer.style.display = 'none';
          }
        });

        folderEl.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.showFolderMenu(e, child as TFolder);
        });

        if (!collapsed) this.renderFolder(child as TFolder, childContainer, depth + 1);
      } else {
        const fileEl = parent.createEl('div', { cls: 'llm-tree-file' });
        fileEl.style.paddingLeft = `${(depth + 1) * 12}px`;
        fileEl.textContent = `📄 ${child.name}`;
        fileEl.title = child.path;

        fileEl.addEventListener('dblclick', () => {
          this.app.workspace.openLinkText(child.path, '', false);
        });

        fileEl.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.showFileMenu(e, child as TFile);
        });
      }
    }
  }

  private showFileMenu(e: MouseEvent, file: TFile): void {
    const menu = document.createElement('div');
    menu.className = 'llm-context-menu';
    menu.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:9999;`;

    const addBtn = menu.createEl('div', { text: t('activeNoteContext'), cls: 'llm-context-menu-item' });
    addBtn.addEventListener('click', () => {
      this.onAddToContext(file.path);
      document.body.removeChild(menu);
    });

    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener('click', () => {
      if (document.body.contains(menu)) document.body.removeChild(menu);
    }, { once: true }), 0);
  }

  private showFolderMenu(_e: MouseEvent, _folder: TFolder): void {
    // Future: folder-level actions
  }

  refresh(): void {
    this.render();
  }

  getElement(): HTMLElement {
    return this.container;
  }
}
