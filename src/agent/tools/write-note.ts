import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class WriteNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'write_note',
    description: 'Bir Obsidian notunun tüm içeriğini yeni içerikle değiştirir. Kullanıcı onayı gerektirir.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault\'a göre not yolu' },
        content: { type: 'string', description: 'Notun yeni içeriği' },
      },
      required: ['path', 'content'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content } = args as { path: string; content: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Hata: "${path}" dosyası bulunamadı.`;

    const oldContent = await context.app.vault.cachedRead(file);

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'write_note',
        targetPath: path,
        description: 'Not içeriği güncelleniyor',
        oldContent,
        newContent: content,
      });
      if (!result.approved) return 'İşlem kullanıcı tarafından reddedildi.';
      await context.app.vault.modify(file, result.editedContent ?? content);
    } else {
      await context.app.vault.modify(file, content);
    }

    return `"${path}" başarıyla güncellendi.`;
  }
}
