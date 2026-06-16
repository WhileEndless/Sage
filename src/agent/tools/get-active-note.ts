import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView } from 'obsidian';

export class GetActiveNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_active_note',
    description: 'Şu anda açık olan notun içeriğini, imleç konumunu ve seçili metni döndürür.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'Aktif not yok.';

    const content = await context.app.vault.cachedRead(file);
    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    let cursorInfo = '';
    let selection = '';

    if (view?.editor) {
      const cursor = view.editor.getCursor();
      cursorInfo = `Satır ${cursor.line + 1}, Sütun ${cursor.ch + 1}`;
      selection = view.editor.getSelection();
    }

    const mtime = new Date(file.stat.mtime).toLocaleString('tr-TR');
    const lines = [`Dosya: ${file.path}`, `Son değiştirme: ${mtime}`];
    if (cursorInfo) lines.push(`İmleç: ${cursorInfo}`);
    if (selection) lines.push(`Seçili metin: ${selection}`);
    lines.push('', 'İçerik:', content);

    return lines.join('\n');
  }
}
