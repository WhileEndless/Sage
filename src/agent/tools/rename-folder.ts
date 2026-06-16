import type { TFolder } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RenameFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'rename_folder',
    description: 'Bir klasörü yeniden adlandırır veya taşır.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Mevcut klasör yolu' },
        newPath: { type: 'string', description: 'Yeni klasör yolu' },
      },
      required: ['path', 'newPath'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, newPath } = args as { path: string; newPath: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const folder = context.app.vault.getAbstractFileByPath(path) as TFolder | null;
    if (!folder) return `Hata: "${path}" klasörü bulunamadı.`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'rename_folder',
      targetPath: path,
      description: `"${path}" → "${newPath}" olarak yeniden adlandırılıyor`,
    });
    if (!result.approved) return 'Reddedildi.';

    await context.app.fileManager.renameFile(folder, newPath);
    return `"${path}" → "${newPath}" olarak yeniden adlandırıldı.`;
  }
}
