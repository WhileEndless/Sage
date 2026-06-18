import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class AppendNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'append_note',
    description: 'Appends text to the end of a note.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Note path' },
        content: { type: 'string', description: 'Text to append' },
      },
      required: ['path', 'content'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content } = args as { path: string; content: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: "${path}" not found.`;

    const existing = await context.app.vault.cachedRead(file);
    const newContent = existing + '\n' + content;

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'append_note',
        targetPath: path,
        description: 'Appending to the end of the note',
        oldContent: existing,
        newContent,
      });
      if (!result.approved) return 'Rejected.';
      await context.app.vault.modify(file, result.editedContent ?? newContent);
    } else {
      await context.app.vault.modify(file, newContent);
    }
    return `Appended to "${path}".`;
  }
}
