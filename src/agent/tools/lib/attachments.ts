import type { App, TFile } from 'obsidian';
import { DocumentExtractor } from '../../../rag/document-extractor';

/**
 * Build a footer that lists PDFs / DOCX / images embedded or linked inside a note, with the
 * resolved vault path and the tool to open each one. Returns '' when there are none. This is
 * what lets the model reach a PDF that lives *inside* a note (e.g. `![[report.pdf]]`).
 */
export function formatAttachments(app: App, file: TFile): string {
  const atts = DocumentExtractor.findAttachments(app, file);
  if (atts.length === 0) return '';
  const lines = atts.map(a =>
    a.kind === 'image'
      ? `- "${a.path}" (image) — view it with read_image(path="${a.path}")`
      : `- "${a.path}" (${a.kind.toUpperCase()}) — read it with read_note(path="${a.path}")`,
  );
  return `\n\nEmbedded/linked documents in this note (open them directly):\n${lines.join('\n')}`;
}
