import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class CreateFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'create_folder',
    description: 'Vault\'da yeni bir klasör oluşturur.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Oluşturulacak klasör yolu' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'create_folder',
        targetPath: path,
        description: 'Klasör oluşturuluyor',
      });
      if (!result.approved) return 'Reddedildi.';
    }

    await context.app.vault.createFolder(path);
    return `"${path}" klasörü oluşturuldu.`;
  }
}
