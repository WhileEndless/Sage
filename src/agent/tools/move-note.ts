import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class MoveNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'move_note',
    description:
      'Bir notu taşır VEYA yeniden adlandırır. "Notu yeniden adlandır", "dosya adını değiştir", ' +
      '"şu notun adı şu olsun" gibi isteklerde KULLAN. Sadece dosya adını değiştirmek için: ' +
      'path="klasör/eski.md", newPath="klasör/yeni.md" (aynı klasör, farklı isim).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Mevcut not yolu (örn: "Notlar/eski.md")' },
        newPath: { type: 'string', description: 'Yeni yol/ad (örn: "Notlar/yeni.md")' },
      },
      required: ['path', 'newPath'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, newPath } = args as { path: string; newPath: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Hata: "${path}" bulunamadı.`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'move_note',
      targetPath: path,
      description: `"${path}" → "${newPath}" taşınıyor`,
    });
    if (!result.approved) return 'Taşıma reddedildi.';

    await context.app.fileManager.renameFile(file, newPath);
    return `"${path}" → "${newPath}" olarak taşındı.`;
  }
}
