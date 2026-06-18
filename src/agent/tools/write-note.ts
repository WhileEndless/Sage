import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class WriteNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'write_note',
    description: 'Replaces the entire content of an Obsidian note with new content. Requires user approval.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Note path relative to the vault' },
        content: { type: 'string', description: 'The new content of the note' },
      },
      required: ['path', 'content'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content } = args as { path: string; content: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: file "${path}" not found.`;

    const oldContent = await context.app.vault.cachedRead(file);

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'write_note',
        targetPath: path,
        description: 'Updating the note content',
        oldContent,
        newContent: content,
      });
      if (!result.approved) return 'Operation rejected by the user.';
      await context.app.vault.modify(file, result.editedContent ?? content);
    } else {
      await context.app.vault.modify(file, content);
    }

    return `"${path}" updated successfully.`;
  }
}
