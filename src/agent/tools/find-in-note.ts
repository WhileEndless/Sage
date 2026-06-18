import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { DocumentExtractor } from '../../rag/document-extractor';

export class FindInNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'find_in_note',
    description:
      'Search for text inside a single note/document and return the matching line numbers with a ' +
      'short snippet (and the page number for PDFs). Use it to locate where something is, then ' +
      'call read_note with that offset to read around it. Works on Markdown/text, PDF, and DOCX.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault-relative path to the note or document.' },
        query: { type: 'string', description: 'Text to search for (case-insensitive by default).' },
        isRegex: {
          type: 'boolean',
          description: 'Treat the query as a JavaScript regular expression (default false).',
        },
        maxMatches: {
          type: 'number',
          description: 'Maximum number of matches to return (default 20).',
        },
      },
      required: ['path', 'query'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, query, isRegex = false, maxMatches = 20 } = args as {
      path: string;
      query: string;
      isRegex?: boolean;
      maxMatches?: number;
    };
    const perm = await this.checkPermission(path, 'read', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Error: file "${path}" not found.`;

    const extracted = await DocumentExtractor.extract(context.app, file);
    if (extracted.kind === 'image' || extracted.kind === 'unsupported') return extracted.note!;

    let matcher: (line: string) => boolean;
    if (isRegex) {
      let re: RegExp;
      try {
        re = new RegExp(query, 'i');
      } catch (e) {
        return `Error: invalid regular expression: ${String(e)}`;
      }
      matcher = line => re.test(line);
    } else {
      const needle = query.toLowerCase();
      matcher = line => line.toLowerCase().includes(needle);
    }

    const lines = extracted.text.split('\n');
    const out: string[] = [];
    let currentPage = 0;
    let count = 0;
    for (let i = 0; i < lines.length; i++) {
      const pageMatch = lines[i].match(/^## Page (\d+)$/);
      if (pageMatch) {
        currentPage = Number(pageMatch[1]);
        continue;
      }
      if (matcher(lines[i])) {
        count++;
        if (out.length < maxMatches) {
          const snippet = lines[i].trim().slice(0, 160);
          const loc = currentPage > 0 ? `Line ${i + 1} (Page ${currentPage})` : `Line ${i + 1}`;
          out.push(`${loc}: ${snippet}`);
        }
      }
    }

    if (count === 0) return `No matches for "${query}" in ${path}.`;
    const header =
      `${count} match${count === 1 ? '' : 'es'} for "${query}" in ${path}` +
      (count > out.length ? ` (showing first ${out.length}):` : ':');
    return `${header}\n${out.join('\n')}`;
  }
}
