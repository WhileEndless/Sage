import type { TFolder } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RenameFolderTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'rename_folder',
    description: 'Renames or moves a folder.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Current folder path' },
        newPath: { type: 'string', description: 'New folder path' },
      },
      required: ['path', 'newPath'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, newPath } = args as { path: string; newPath: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const folder = context.app.vault.getAbstractFileByPath(path) as TFolder | null;
    if (!folder) return `Error: folder "${path}" not found.`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'rename_folder',
      targetPath: path,
      description: `Renaming "${path}" → "${newPath}"`,
    });
    if (!result.approved) return 'Rejected.';

    await context.app.fileManager.renameFile(folder, newPath);
    return `Renamed "${path}" → "${newPath}".`;
  }
}
