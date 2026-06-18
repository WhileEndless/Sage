import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView } from 'obsidian';

export class ReplaceSelectionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'replace_selection',
    description: 'Replaces the selected text in the active editor with new text.',
    parameters: {
      type: 'object',
      properties: {
        newText: { type: 'string', description: 'The new text that will replace the selected text' },
      },
      required: ['newText'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { newText } = args as { newText: string };
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'Error: No active note.';

    const perm = await this.checkPermission(file.path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.editor) return 'Error: The editor is not active.';

    const selection = view.editor.getSelection();
    if (!selection) return 'Error: No selected text.';

    const result = await context.approvalQueue.enqueue({
      toolName: 'replace_selection',
      targetPath: file.path,
      description: 'Replacing the selected text',
      oldContent: selection,
      newContent: newText,
    });
    if (!result.approved) return 'Rejected.';

    view.editor.replaceSelection(result.editedContent ?? newText);
    return 'Selected text replaced.';
  }
}
