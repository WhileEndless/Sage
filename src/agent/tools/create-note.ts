import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class CreateNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'create_note',
    description: 'Vault\'da yeni bir Obsidian notu oluşturur.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Oluşturulacak notun vault\'a göre yolu (örn. "Projeler/yeni.md")' },
        content: { type: 'string', description: 'Notun başlangıç içeriği' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content = '' } = args as { path: string; content?: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    if (context.app.vault.getAbstractFileByPath(path)) return `Hata: "${path}" zaten mevcut.`;

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'create_note',
        targetPath: path,
        description: 'Yeni not oluşturuluyor',
        newContent: content,
      });
      if (!result.approved) return 'İşlem reddedildi.';
    }

    await context.app.vault.create(path, content);
    return `"${path}" oluşturuldu.`;
  }
}
