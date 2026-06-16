import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ReadNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_note',
    description: 'Bir Obsidian notunun tam içeriğini ve metadata\'sını okur.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault\'a göre not yolu (örn. "Projeler/toplantı.md")' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'read', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Hata: "${path}" dosyası bulunamadı.`;

    const content = await context.app.vault.cachedRead(file);
    const cache = context.app.metadataCache.getFileCache(file);
    const tags = (cache?.tags ?? []).map(t => t.tag);
    const mtime = new Date(file.stat.mtime).toLocaleString('tr-TR');

    return `Dosya: ${path}\nSon değiştirme: ${mtime}\nEtiketler: ${tags.join(', ') || 'yok'}\n\n${content}`;
  }
}
