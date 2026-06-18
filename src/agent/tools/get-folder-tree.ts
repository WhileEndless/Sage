import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

interface FileEntry { path: string; mtime: Date; size: number }

export class GetFolderTreeTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_folder_tree',
    description:
      'Returns all files in a folder along with their last-modified dates. ' +
      'Use it for questions like "most recently updated", "oldest", "all notes in the folder", "parent folder contents". ' +
      'Results are sorted by mtime (newest first). ' +
      'To find the parent folder of the active note, drop everything after the last "/" in the path: ' +
      '"Projects/Web/index.md" → path="Projects/Web".',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Folder path (e.g. "Projects/Web"). Empty = root.',
        },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path = '' } = args as { path?: string };

    const folder = path
      ? (context.app.vault.getAbstractFileByPath(path) as TFolder | null)
      : context.app.vault.getRoot();

    if (!folder || !('children' in folder)) return `Error: Folder "${path}" not found.`;

    const files: FileEntry[] = [];
    this.collect(folder as TFolder, files, 500);

    if (files.length === 0) return `Folder "${path || 'Root'}" is empty.`;

    files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

    const lines: string[] = [`Folder: ${path || 'Root'} — ${files.length} files (newest first)\n`];
    for (const f of files) {
      const kb = (f.size / 1024).toFixed(1);
      const dt = f.mtime.toLocaleString('tr-TR');
      lines.push(`📄 ${f.path}  |  ${dt}  |  ${kb} KB`);
    }
    lines.push(`\nMost recently updated: ${files[0].path} (${files[0].mtime.toLocaleString('tr-TR')})`);
    return lines.join('\n');
  }

  private collect(folder: TFolder, out: FileEntry[], max: number): void {
    for (const child of folder.children) {
      if (out.length >= max) { out.push({ path: '… (limit: use search_vault for more)', mtime: new Date(0), size: 0 }); return; }
      if ('children' in child) {
        this.collect(child as TFolder, out, max);
      } else {
        const f = child as TFile;
        out.push({ path: f.path, mtime: new Date(f.stat.mtime), size: f.stat.size });
      }
    }
  }
}
