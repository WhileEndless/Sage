import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { DocumentExtractor } from '../../rag/document-extractor';
import { formatAttachments } from './lib/attachments';
import { sliceLines, DEFAULT_LIMIT } from './lib/window';

export class ReadNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_note',
    description:
      'Read a note or document from the vault as text. Supports Markdown and plain-text files, ' +
      'PDFs, and DOCX files (PDF text is annotated with "## Page N" markers). Long files are ' +
      'paginated: use offset/limit to read one window at a time and scroll through large ' +
      'documents instead of loading everything at once. Tip: call find_in_note first to locate a ' +
      'position, then read_note at that offset.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Vault-relative path, e.g. "Projects/meeting.md" or "Docs/report.pdf".',
        },
        offset: {
          type: 'number',
          description: '1-based line number to start reading from (default 1).',
        },
        limit: {
          type: 'number',
          description: `Maximum number of lines to return (default ${DEFAULT_LIMIT}).`,
        },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, offset, limit } = args as { path: string; offset?: number; limit?: number };
    const perm = await this.checkPermission(path, 'read', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: file "${path}" not found.`;

    const extracted = await DocumentExtractor.extract(context.app, file);
    if (extracted.kind === 'image' || extracted.kind === 'unsupported') return extracted.note!;

    const cache = context.app.metadataCache.getFileCache(file);
    const tags = (cache?.tags ?? []).map(t => t.tag);
    const mtime = new Date(file.stat.mtime).toLocaleString();

    const win = sliceLines(extracted.text, offset, limit, 'read_note');

    const header = [`File: ${path}`, `Modified: ${mtime}`, `Tags: ${tags.join(', ') || 'none'}`];
    if (extracted.kind === 'pdf') header.push(`Type: PDF (${extracted.pages} pages)`);
    if (extracted.kind === 'docx') header.push('Type: DOCX');
    header.push(win.summary + (win.hint ? ` ${win.hint}` : ''));

    const attachments = extracted.kind === 'text' ? formatAttachments(context.app, file) : '';

    return `${header.join('\n')}\n\n${win.body}${attachments}`;
  }
}
