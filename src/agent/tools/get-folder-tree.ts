import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

interface FileEntry { path: string; mtime: Date; size: number }

export class GetFolderTreeTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_folder_tree',
    description:
      'Bir klasörün tüm dosyalarını son değişiklik tarihleriyle birlikte döndürür. ' +
      '"En son güncellenen", "en eski", "klasördeki tüm notlar", "üst klasör içeriği" gibi ' +
      'sorularda kullan. Sonuçlar mtimeye göre sıralıdır (en yeni önce). ' +
      'Aktif notun üst klasörünü bulmak için yoldan son "/" sonrasını çıkar: ' +
      '"Projects/Web/index.md" → path="Projects/Web".',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Klasör yolu (örn. "Projects/Web"). Boş = kök.',
        },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path = '' } = args as { path?: string };

    const folder = path
      ? (context.app.vault.getAbstractFileByPath(path) as TFolder | null)
      : context.app.vault.getRoot();

    if (!folder || !('children' in folder)) return `Hata: "${path}" klasörü bulunamadı.`;

    const files: FileEntry[] = [];
    this.collect(folder as TFolder, files, 500);

    if (files.length === 0) return `"${path || 'Kök'}" klasörü boş.`;

    files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

    const lines: string[] = [`Klasör: ${path || 'Kök'} — ${files.length} dosya (en yeni önce)\n`];
    for (const f of files) {
      const kb = (f.size / 1024).toFixed(1);
      const dt = f.mtime.toLocaleString('tr-TR');
      lines.push(`📄 ${f.path}  |  ${dt}  |  ${kb} KB`);
    }
    lines.push(`\nEn son güncellenen: ${files[0].path} (${files[0].mtime.toLocaleString('tr-TR')})`);
    return lines.join('\n');
  }

  private collect(folder: TFolder, out: FileEntry[], max: number): void {
    for (const child of folder.children) {
      if (out.length >= max) { out.push({ path: '… (limit: daha fazla için search_vault kullan)', mtime: new Date(0), size: 0 }); return; }
      if ('children' in child) {
        this.collect(child as TFolder, out, max);
      } else {
        const f = child as TFile;
        out.push({ path: f.path, mtime: new Date(f.stat.mtime), size: f.stat.size });
      }
    }
  }
}
