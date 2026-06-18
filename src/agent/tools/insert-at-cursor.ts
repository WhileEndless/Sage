import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView } from 'obsidian';

export class InsertAtCursorTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'insert_at_cursor',
    description: 'Inserts text at the cursor position in the active editor.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to insert' },
      },
      required: ['text'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { text } = args as { text: string };
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'Error: No active note.';

    const perm = await this.checkPermission(file.path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.editor) return 'Error: Editor is not active.';

    if (this.needsApproval(file.path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'insert_at_cursor',
        targetPath: file.path,
        description: 'Inserting text at cursor position',
        newContent: text,
      });
      if (!result.approved) return 'Rejected.';
    }

    view.editor.replaceSelection(text);
    return 'Text inserted.';
  }
}
