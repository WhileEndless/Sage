import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView } from 'obsidian';

export class ReplaceSelectionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'replace_selection',
    description: 'Aktif editörde seçili metni yeni metinle değiştirir.',
    parameters: {
      type: 'object',
      properties: {
        newText: { type: 'string', description: 'Seçili metnin yerini alacak yeni metin' },
      },
      required: ['newText'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { newText } = args as { newText: string };
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'Hata: Aktif not yok.';

    const perm = await this.checkPermission(file.path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.editor) return 'Hata: Editör aktif değil.';

    const selection = view.editor.getSelection();
    if (!selection) return 'Hata: Seçili metin yok.';

    const result = await context.approvalQueue.enqueue({
      toolName: 'replace_selection',
      targetPath: file.path,
      description: 'Seçili metin değiştiriliyor',
      oldContent: selection,
      newContent: newText,
    });
    if (!result.approved) return 'Reddedildi.';

    view.editor.replaceSelection(result.editedContent ?? newText);
    return 'Seçili metin değiştirildi.';
  }
}
