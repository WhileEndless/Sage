import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView } from 'obsidian';

export class InsertAtCursorTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'insert_at_cursor',
    description: 'Aktif editörde imleç konumuna metin ekler.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Eklenecek metin' },
      },
      required: ['text'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { text } = args as { text: string };
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'Hata: Aktif not yok.';

    const perm = await this.checkPermission(file.path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.editor) return 'Hata: Editör aktif değil.';

    if (this.needsApproval(file.path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'insert_at_cursor',
        targetPath: file.path,
        description: 'İmleç konumuna metin ekleniyor',
        newContent: text,
      });
      if (!result.approved) return 'Reddedildi.';
    }

    view.editor.replaceSelection(text);
    return 'Metin eklendi.';
  }
}
