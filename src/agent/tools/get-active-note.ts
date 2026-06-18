import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { MarkdownView, type TFile } from 'obsidian';
import { DocumentExtractor } from '../../rag/document-extractor';
import { formatAttachments } from './lib/attachments';
import { sliceLines, DEFAULT_LIMIT } from './lib/window';

export class GetActiveNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_active_note',
    description:
      'Return the currently open note/document together with the cursor position and selected ' +
      'text. Long files are paginated via offset/limit so you can scroll through them. Works for ' +
      'Markdown/text, PDF, and DOCX files.',
    parameters: {
      type: 'object',
      properties: {
        offset: {
          type: 'number',
          description: '1-based line number to start reading from (default 1).',
        },
        limit: {
          type: 'number',
          description: `Maximum number of lines to return (default ${DEFAULT_LIMIT}).`,
        },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { offset, limit } = (args ?? {}) as { offset?: number; limit?: number };
    const file = context.app.workspace.getActiveFile();
    if (!file) return 'No active note.';

    const extracted = await DocumentExtractor.extract(context.app, file as TFile);
    if (extracted.kind === 'image' || extracted.kind === 'unsupported') return extracted.note!;

    const view = context.app.workspace.getActiveViewOfType(MarkdownView);
    let cursorInfo = '';
    let selection = '';
    if (view?.editor) {
      const cursor = view.editor.getCursor();
      cursorInfo = `Line ${cursor.line + 1}, Column ${cursor.ch + 1}`;
      selection = view.editor.getSelection();
    }

    const mtime = new Date(file.stat.mtime).toLocaleString();
    const win = sliceLines(extracted.text, offset, limit, 'get_active_note');

    const lines = [`File: ${file.path}`, `Modified: ${mtime}`];
    if (extracted.kind === 'pdf') lines.push(`Type: PDF (${extracted.pages} pages)`);
    if (cursorInfo) lines.push(`Cursor: ${cursorInfo}`);
    if (selection) lines.push(`Selection: ${selection}`);
    lines.push(win.summary + (win.hint ? ` ${win.hint}` : ''));
    lines.push('', win.body);

    const attachments = extracted.kind === 'text' ? formatAttachments(context.app, file as TFile) : '';

    return lines.join('\n') + attachments;
  }
}
