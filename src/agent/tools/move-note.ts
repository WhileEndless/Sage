import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class MoveNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'move_note',
    description:
      'Moves OR renames a note. USE for requests like "rename the note", "change the file name", ' +
      '"make this note\'s name X". To only change the file name: ' +
      'path="folder/old.md", newPath="folder/new.md" (same folder, different name).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Current note path (e.g. "Notes/old.md")' },
        newPath: { type: 'string', description: 'New path/name (e.g. "Notes/new.md")' },
      },
      required: ['path', 'newPath'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, newPath } = args as { path: string; newPath: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: "${path}" not found.`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'move_note',
      targetPath: path,
      description: `Moving "${path}" → "${newPath}"`,
    });
    if (!result.approved) return 'Move rejected.';

    await context.app.fileManager.renameFile(file, newPath);
    return `Moved "${path}" → "${newPath}".`;
  }
}
