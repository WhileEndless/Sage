import type { App, TFile } from 'obsidian';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import * as mammoth from 'mammoth/mammoth.browser';

// Run pdf.js on the main thread instead of spawning a web worker. Registering the worker's
// message handler on globalThis makes PDFWorker._initialize() use it directly (see the
// `#mainThreadWorkerMessageHandler` getter in pdf.mjs). This keeps everything in a single
// bundled file with no separate worker asset to ship.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;

export type ExtractKind = 'text' | 'pdf' | 'docx' | 'image' | 'unsupported';

export interface ExtractResult {
  kind: ExtractKind;
  /** Extracted plain text. Empty for `image` / `unsupported`. */
  text: string;
  /** Page count for PDFs. */
  pages?: number;
  /** A message describing why no text is available (image / unsupported file). */
  note?: string;
}

// Plain-text and source/data formats read directly via the vault (UTF-8).
const TEXT_EXTS = new Set([
  'md', 'markdown', 'txt', 'text', 'log', 'csv', 'tsv', 'json', 'jsonl', 'xml',
  'yaml', 'yml', 'html', 'htm', 'ini', 'toml', 'env', 'js', 'ts', 'jsx', 'tsx',
  'mjs', 'cjs', 'py', 'java', 'c', 'cpp', 'cc', 'h', 'hpp', 'go', 'rs', 'rb',
  'php', 'sh', 'bash', 'zsh', 'css', 'scss', 'sql', 'r', 'kt', 'swift',
]);
const PDF_EXTS = new Set(['pdf']);
const DOCX_EXTS = new Set(['docx']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico']);

/** Files whose text content can be extracted and therefore indexed for RAG. */
export function isExtractable(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXTS.has(ext) || PDF_EXTS.has(ext) || DOCX_EXTS.has(ext);
}

/** Classify a path by extension without reading it. */
export function classifyPath(path: string): ExtractKind {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  if (PDF_EXTS.has(ext)) return 'pdf';
  if (DOCX_EXTS.has(ext)) return 'docx';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (TEXT_EXTS.has(ext)) return 'text';
  return 'unsupported';
}

export interface Attachment {
  path: string;
  kind: ExtractKind;
}

export class DocumentExtractor {
  // Small mtime-keyed cache so paginated reads of the same PDF/docx don't re-extract.
  private static cache = new Map<string, { mtime: number; result: ExtractResult }>();
  private static readonly MAX_CACHE = 6;

  static async extract(app: App, file: TFile): Promise<ExtractResult> {
    const ext = file.extension.toLowerCase();

    if (TEXT_EXTS.has(ext)) {
      return { kind: 'text', text: await app.vault.cachedRead(file) };
    }

    if (IMAGE_EXTS.has(ext)) {
      return {
        kind: 'image',
        text: '',
        note: `"${file.path}" is an image (.${ext}). Use the read_image tool to view it with a vision model.`,
      };
    }

    if (PDF_EXTS.has(ext) || DOCX_EXTS.has(ext)) {
      const cached = this.cache.get(file.path);
      if (cached && cached.mtime === file.stat.mtime) return cached.result;
      const result = PDF_EXTS.has(ext)
        ? await this.extractPdf(app, file)
        : await this.extractDocx(app, file);
      this.putCache(file.path, file.stat.mtime, result);
      return result;
    }

    return {
      kind: 'unsupported',
      text: '',
      note:
        `"${file.path}" is a binary/unsupported file (.${ext}); its text cannot be extracted. ` +
        'Readable formats: Markdown/plain text, PDF, and DOCX. Images can be viewed with read_image.',
    };
  }

  /**
   * Resolve PDFs / DOCX / images that a note embeds or links to (e.g. `![[report.pdf]]`),
   * so the model can open them directly with read_note / read_image. Uses Obsidian's link
   * resolution, so partial linkpaths are turned into real vault paths.
   */
  static findAttachments(app: App, file: TFile): Attachment[] {
    const cache = app.metadataCache.getFileCache(file);
    if (!cache) return [];
    const refs = [...(cache.embeds ?? []), ...(cache.links ?? [])];
    const seen = new Set<string>();
    const out: Attachment[] = [];
    for (const ref of refs) {
      const linkpath = ref.link?.split('#')[0]?.trim();
      if (!linkpath) continue;
      const dest = app.metadataCache.getFirstLinkpathDest(linkpath, file.path);
      if (!dest || dest.path === file.path || seen.has(dest.path)) continue;
      const kind = classifyPath(dest.path);
      if (kind === 'pdf' || kind === 'docx' || kind === 'image') {
        seen.add(dest.path);
        out.push({ path: dest.path, kind });
      }
    }
    return out;
  }

  private static async extractPdf(app: App, file: TFile): Promise<ExtractResult> {
    const buffer = await app.vault.adapter.readBinary(file.path);
    const doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false, // CVE-2024-4367 mitigation: never eval font programs
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0, // suppress benign "standardFontDataUrl" warnings
    }).promise;

    const pages = doc.numPages;
    const parts: string[] = [];
    try {
      for (let p = 1; p <= pages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        let pageText = '';
        for (const item of tc.items) {
          if (!('str' in item)) continue; // skip marked-content items
          pageText += item.str;
          pageText += item.hasEOL ? '\n' : ' ';
        }
        // `## Page N` is a markdown heading, so MarkdownChunker records the page in the
        // heading path and search results / windowed reads can report the page number.
        parts.push(`## Page ${p}\n${pageText.trim()}`);
        page.cleanup();
      }
    } finally {
      await doc.destroy();
    }

    return { kind: 'pdf', text: parts.join('\n\n'), pages };
  }

  private static async extractDocx(app: App, file: TFile): Promise<ExtractResult> {
    const buffer = await app.vault.adapter.readBinary(file.path);
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return { kind: 'docx', text: result.value };
  }

  private static putCache(path: string, mtime: number, result: ExtractResult): void {
    if (this.cache.size >= this.MAX_CACHE) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(path, { mtime, result });
  }
}
