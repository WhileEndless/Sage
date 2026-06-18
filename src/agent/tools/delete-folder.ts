import type { TFolder, TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class DeleteFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'delete_folder',
    description: 'Deletes a folder and all of its contents. User approval is required.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of the folder to delete' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'delete', context);
    if (!perm.allowed) return perm.reason!;

    const folder = context.app.vault.getAbstractFileByPath(path) as TFolder | null;
    if (!folder) return `Error: "${path}" not found.`;

    const files = context.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(path + '/'));
    const result = await context.approvalQueue.enqueue({
      toolName: 'delete_folder',
      targetPath: path,
      description: 'Deleting folder',
      isDangerous: true,
      itemCount: files.length,
    });
    if (!result.approved) return 'Deletion rejected.';

    await context.app.vault.trash(folder, true);
    return `Folder "${path}" (${files.length} files) moved to trash.`;
  }
}
