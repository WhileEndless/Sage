import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { VaultChunk } from '../../types';
import type { VectorStore } from '../../rag/vectorstore';
import type { EmbeddingProvider } from '../../rag/embeddings';
import { VectorSearch } from '../../rag/search';

export class SearchVaultTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'search_vault',
    description:
      "Vault'daki notlarda semantik/kelime araması yapar ve en alakalı içerikleri döndürür. " +
      "İsteğe bağlı folder parametresiyle aramayı belirli bir klasörle sınırlayabilirsin. " +
      "Örnek: folder='Projects/Web' ile sadece o klasördeki notlarda ara.",
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Arama sorgusu' },
        topK:  { type: 'number', description: 'Döndürülecek maksimum sonuç sayısı (varsayılan 5)' },
        folder: {
          type: 'string',
          description: 'Aramayı bu klasörle sınırla (örn. "Projects/Web"). Boş = tüm vault.',
        },
      },
      required: ['query'],
    },
  };

  constructor(private vectorStore: VectorStore, private embedProvider: EmbeddingProvider) {
    super();
  }

  async execute(args: unknown, _context: ToolContext): Promise<string> {
    const { query, topK = 5, folder = '' } = args as {
      query: string;
      topK?: number;
      folder?: string;
    };

    const allChunks = await this.vectorStore.getChunksWithEmbeddings();
    const base = allChunks.length > 0 ? allChunks : await this.vectorStore.getAllChunks();

    // Filter to folder scope if specified
    const prefix = folder ? (folder.endsWith('/') ? folder : folder + '/') : '';
    const scoped = folder
      ? base.filter(c => c.filePath.startsWith(prefix) || c.filePath === folder)
      : base;

    if (scoped.length === 0) {
      return folder
        ? `"${folder}" klasöründe indekslenmiş içerik bulunamadı. get_folder_tree veya list_folder kullan.`
        : 'Vault indeksi boş.';
    }

    let results: Array<VaultChunk & { score: number }>;
    const { embeddings } = await this.embedProvider.embed([query]);
    if (embeddings[0]?.length) {
      results = VectorSearch.search(embeddings[0], query, scoped, Number(topK));
    } else {
      results = VectorSearch.tfidfSearch(query, scoped, Number(topK));
    }

    if (results.length === 0) return 'Sonuç bulunamadı.';

    return results.map((r, i) => {
      const heading = r.headingPath.join(' > ');
      return `[${i + 1}] ${r.filePath}${heading ? ` > ${heading}` : ''} (skor: ${r.score.toFixed(3)})\n${r.content.slice(0, 300)}...`;
    }).join('\n\n---\n\n');
  }
}
