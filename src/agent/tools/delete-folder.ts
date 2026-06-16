import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class DeleteFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'delete_folder',
    description: 'Bir klasörü ve tüm içeriğini siler. Kullanıcı onayı zorunludur.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Silinecek klasör yolu' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'delete', context);
    if (!perm.allowed) return perm.reason!;

    const folder = context.app.vault.getAbstractFileByPath(path) as TFolder | null;
    if (!folder) return `Hata: "${path}" bulunamadı.`;

    const files = context.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(path + '/'));
    const result = await context.approvalQueue.enqueue({
      toolName: 'delete_folder',
      targetPath: path,
      description: 'Klasör siliniyor',
      isDangerous: true,
      itemCount: files.length,
    });
    if (!result.approved) return 'Silme reddedildi.';

    await context.app.vault.trash(folder, true);
    return `"${path}" klasörü (${files.length} dosya) çöp kutusuna taşındı.`;
  }
}
