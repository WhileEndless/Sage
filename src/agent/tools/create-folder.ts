import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class CreateFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'create_folder',
    description: 'Creates a new folder in the vault.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of the folder to create' },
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
        description: 'Creating folder',
      });
      if (!result.approved) return 'Rejected.';
    }

    await context.app.vault.createFolder(path);
    return `Folder "${path}" created.`;
  }
}
