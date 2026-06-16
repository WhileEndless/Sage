import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_folder',
    description:
      'Bir klasörün içeriğini listeler. ' +
      'path boş bırakılırsa vault kökü listelenir (tüm notlara genel bakış için idealdir). ' +
      'recursive=true ile tüm alt klasörler dahil listelenir (en fazla 300 öğe). ' +
      '"Tüm notlarım", "vault\'ta ne var", "hangi dosyalar var" gibi sorularda path="" ve recursive=true kullan.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Klasör yolu. Boş bırakılırsa kök klasör. Örnek: "Projeler" veya ""',
        },
        recursive: {
          type: 'boolean',
          description: 'Alt klasörleri de dahil et (varsayılan: false)',
        },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path = '', recursive = false } = args as { path?: string; recursive?: boolean };

    const folder = path
      ? (context.app.vault.getAbstractFileByPath(path) as TFolder | null)
      : context.app.vault.getRoot();

    if (!folder || !('children' in folder)) return `Hata: "${path}" klasörü bulunamadı.`;

    const lines: string[] = [`Klasör: ${path || 'Kök (vault geneli)'}\n`];

    if (recursive) {
      const allFiles: string[] = [];
      this.collectFiles(folder as TFolder, '', allFiles, 300);
      lines.push(...allFiles);
      lines.push(`\nToplam: ${allFiles.length} öğe`);
    } else {
      const children = (folder as TFolder).children;
      for (const child of children) {
        if ('children' in child) {
          const sub = child as TFolder;
          lines.push(`📁 ${sub.path}/  (${sub.children.length} öğe)`);
        } else {
          const f = child as TFile;
          const size = (f.stat.size / 1024).toFixed(1);
          const mtime = new Date(f.stat.mtime).toLocaleString('tr-TR');
          lines.push(`📄 ${f.path}  (${size} KB, son değişiklik: ${mtime})`);
        }
      }
      lines.push(`\nToplam: ${children.length} öğe. Mtime'a göre sıralı liste için get_folder_tree kullan.`);
    }

    return lines.join('\n');
  }

  private collectFiles(folder: TFolder, prefix: string, out: string[], max: number): void {
    if (out.length >= max) return;
    for (const child of folder.children) {
      if (out.length >= max) { out.push('… (limit aşıldı, arama için search_vault kullan)'); return; }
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
