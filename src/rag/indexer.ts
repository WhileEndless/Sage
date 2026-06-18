import type { App, TFile } from 'obsidian';
import type { VaultChunk } from '../types';
import { MarkdownChunker } from './chunker';
import { EmbeddingProvider } from './embeddings';
import { VectorStore } from './vectorstore';
import { DocumentExtractor, isExtractable } from './document-extractor';

// Skip extraction for files larger than this (binary PDFs/DOCX can be huge); they remain
// readable on demand via read_note's windowing, just not auto-indexed.
const MAX_INDEX_BYTES = 25 * 1024 * 1024;
// Cap extracted text fed to the embedder so one giant document can't dominate the index.
const MAX_INDEX_CHARS = 200_000;

export class VaultIndexer {
  private chunker: MarkdownChunker;
  private isIndexing = false;
  private unsubscribe: (() => void) | null = null;

  onProgress?: (indexed: number, total: number) => void;
  onComplete?: (total: number) => void;

  constructor(
    private vectorStore: VectorStore,
    private embedProvider: EmbeddingProvider,
    chunkSize: number,
    chunkOverlap: number,
  ) {
    this.chunker = new MarkdownChunker(chunkSize, chunkOverlap);
  }

  updateChunker(chunkSize: number, chunkOverlap: number): void {
    this.chunker = new MarkdownChunker(chunkSize, chunkOverlap);
  }

  async indexAll(app: App, force = false): Promise<void> {
    if (this.isIndexing) return;
    this.isIndexing = true;
    const files = app.vault.getFiles().filter(f => isExtractable(f.path));
    let indexed = 0;

    for (const file of files) {
      try {
        if (!force) {
          const stored = await this.vectorStore.getMtimeForFile(file.path);
          if (stored === file.stat.mtime) { indexed++; continue; }
        }
        await this.indexFile(file, app);
      } catch {
        // skip problematic files
      }
      indexed++;
      this.onProgress?.(indexed, files.length);
      if (indexed % 10 === 0) await new Promise(r => setTimeout(r, 0));
    }

    this.isIndexing = false;
    this.onComplete?.(files.length);
  }

  async indexFile(file: TFile, app: App): Promise<void> {
    if (file.stat.size > MAX_INDEX_BYTES) {
      await this.vectorStore.deleteChunksByFile(file.path);
      return;
    }

    const extracted = await DocumentExtractor.extract(app, file);
    if (extracted.kind === 'image' || extracted.kind === 'unsupported' || !extracted.text.trim()) {
      await this.vectorStore.deleteChunksByFile(file.path);
      return;
    }

    const content = extracted.text.length > MAX_INDEX_CHARS
      ? extracted.text.slice(0, MAX_INDEX_CHARS)
      : extracted.text;
    const cache = app.metadataCache.getFileCache(file);
    const tags = (cache?.tags ?? []).map(t => t.tag);

    const rawChunks = this.chunker.chunk(content);
    const texts = rawChunks.map(c => `${file.path}\n${c.headingPath.join(' > ')}\n${c.content}`);

    const { embeddings } = await this.embedProvider.embed(texts);

    const chunks: VaultChunk[] = rawChunks.map((c, i) => ({
      id: `${file.path}::${i}`,
      filePath: file.path,
      fileName: file.name,
      heading: c.heading,
      headingPath: c.headingPath,
      content: c.content,
      embedding: embeddings[i],
      mtime: file.stat.mtime,
      tags,
    }));

    await this.vectorStore.deleteChunksByFile(file.path);
    await this.vectorStore.upsertChunks(chunks);
  }

  startWatching(app: App): () => void {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const ref1 = app.vault.on('modify', (file) => {
      if (!isExtractable(file.path)) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => this.indexFile(file as TFile, app), 2000);
    });
    const ref2 = app.vault.on('create', (file) => {
      if (!isExtractable(file.path)) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => this.indexFile(file as TFile, app), 2000);
    });
    const ref3 = app.vault.on('delete', (file) => {
      this.vectorStore.deleteChunksByFile(file.path);
    });
    const ref4 = app.vault.on('rename', (file, oldPath) => {
      this.vectorStore.deleteChunksByFile(oldPath);
      if (isExtractable(file.path)) this.indexFile(file as TFile, app);
    });

    this.unsubscribe = () => {
      app.vault.offref(ref1);
      app.vault.offref(ref2);
      app.vault.offref(ref3);
      app.vault.offref(ref4);
      if (debounceTimer) clearTimeout(debounceTimer);
    };

    return this.unsubscribe;
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
