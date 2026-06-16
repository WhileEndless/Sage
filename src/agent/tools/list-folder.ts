import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_folder',
    description: 'Bir klasörün içeriğini listeler. path boş bırakılırsa kök klasör listelenir.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Klasör yolu (boş = kök)' },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path = '' } = args as { path?: string };
    const targetPath = path || '/';

    const folder = path
      ? context.app.vault.getAbstractFileByPath(path) as TFolder | null
      : context.app.vault.getRoot();

    if (!folder) return `Hata: "${path}" bulunamadı.`;

    const lines: string[] = [`Klasör: ${targetPath || 'Kök'}\n`];
    for (const child of folder.children) {
      if ('children' in child) {
        lines.push(`📁 ${child.name}/`);
      } else {
        const f = child as TFile;
        const mtime = new Date(f.stat.mtime).toLocaleString('tr-TR');
        const size = (f.stat.size / 1024).toFixed(1);
        lines.push(`📄 ${f.name} (${size} KB, ${mtime})`);
      }
    }

    return lines.join('\n');
  }
}
