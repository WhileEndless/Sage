import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class DeleteNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'delete_note',
    description: 'Moves a note to the trash. User approval is required.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of the note to delete' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'delete', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: "${path}" not found.`;

    const oldContent = await context.app.vault.cachedRead(file);
    const result = await context.approvalQueue.enqueue({
      toolName: 'delete_note',
      targetPath: path,
      description: 'Deleting note',
      oldContent,
      isDangerous: true,
    });
    if (!result.approved) return 'Deletion rejected.';

    await context.app.vault.trash(file, true);
    return `"${path}" moved to trash.`;
  }
}
