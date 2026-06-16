import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { VaultChunk } from '../../types';
import type { VectorStore } from '../../rag/vectorstore';
import type { EmbeddingProvider } from '../../rag/embeddings';
import { VectorSearch } from '../../rag/search';

export class SearchVaultTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'search_vault',
    description: 'Vault\'daki notlarda semantik arama yapar ve en alakalı içerikleri döndürür.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Arama sorgusu' },
        topK: { type: 'string', description: 'Döndürülecek maksimum sonuç sayısı (varsayılan 5)' },
      },
      required: ['query'],
    },
  };

  constructor(private vectorStore: VectorStore, private embedProvider: EmbeddingProvider) {
    super();
  }

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { query, topK = 5 } = args as { query: string; topK?: number };

    const chunks = await this.vectorStore.getChunksWithEmbeddings();
    let results: Array<VaultChunk & { score: number }>;

    if (chunks.length > 0) {
      const { embeddings } = await this.embedProvider.embed([query]);
      if (embeddings[0] && embeddings[0].length > 0) {
        results = VectorSearch.search(embeddings[0], chunks, Number(topK));
      } else {
        results = VectorSearch.tfidfSearch(query, chunks, Number(topK));
      }
    } else {
      const allChunks = await this.vectorStore.getAllChunks();
      results = VectorSearch.tfidfSearch(query, allChunks, Number(topK));
    }

    if (results.length === 0) return 'Sonuç bulunamadı.';

    return results.map((r, i) => {
      const heading = r.headingPath.join(' > ');
      return `[${i + 1}] ${r.fileName}${heading ? ` > ${heading}` : ''} (skor: ${r.score.toFixed(3)})\n${r.content.slice(0, 300)}...`;
    }).join('\n\n---\n\n');
  }
}
