import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_folder',
    description:
      'Lists the contents of a folder. ' +
      'If path is left empty, the vault root is listed (ideal for an overview of all notes). ' +
      'With recursive=true, all subfolders are included (up to 300 items). ' +
      'For questions like "all my notes", "what is in the vault", "which files exist", use path="" and recursive=true.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Folder path. If left empty, the root folder. Example: "Projects" or ""',
        },
        recursive: {
          type: 'boolean',
          description: 'Include subfolders too (default: false)',
        },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path = '', recursive = false } = args as { path?: string; recursive?: boolean };

    const folder = path
      ? (context.app.vault.getAbstractFileByPath(path) as TFolder | null)
      : context.app.vault.getRoot();

    if (!folder || !('children' in folder)) return `Error: Folder "${path}" not found.`;

    const lines: string[] = [`Folder: ${path || 'Root (entire vault)'}\n`];

    if (recursive) {
      const allFiles: string[] = [];
      this.collectFiles(folder as TFolder, '', allFiles, 300);
      lines.push(...allFiles);
      lines.push(`\nTotal: ${allFiles.length} items`);
    } else {
      const children = (folder as TFolder).children;
      for (const child of children) {
        if ('children' in child) {
          const sub = child as TFolder;
          lines.push(`📁 ${sub.path}/  (${sub.children.length} items)`);
        } else {
          const f = child as TFile;
          const size = (f.stat.size / 1024).toFixed(1);
          const mtime = new Date(f.stat.mtime).toLocaleString('tr-TR');
          lines.push(`📄 ${f.path}  (${size} KB, last modified: ${mtime})`);
        }
      }
      lines.push(`\nTotal: ${children.length} items. Use get_folder_tree for a list sorted by mtime.`);
    }

    return lines.join('\n');
  }

  private collectFiles(folder: TFolder, prefix: string, out: string[], max: number): void {
    if (out.length >= max) return;
    for (const child of folder.children) {
      if (out.length >= max) { out.push('… (limit exceeded, use search_vault to search)'); return; }
      if ('children' in child) {
        const sub = child as TFolder;
        out.push(`📁 ${sub.path}/`);
        this.collectFiles(sub, prefix, out, max);
      } else {
        const f = child as TFile;
        const mtime = new Date(f.stat.mtime).toLocaleString('tr-TR');
        out.push(`📄 ${f.path}  (${mtime})`);
      }
    }
  }
}
