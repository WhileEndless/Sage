import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { VaultChunk } from '../../types';
import type { VectorStore } from '../../rag/vectorstore';
import type { EmbeddingProvider } from '../../rag/embeddings';
import { VectorSearch } from '../../rag/search';

export class SearchVaultTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'search_vault',
    description:
      "Performs a semantic/keyword search over the notes in the vault and returns the most relevant content. " +
      "With the optional folder parameter you can limit the search to a specific folder. " +
      "Example: folder='Projects/Web' searches only the notes in that folder.",
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
        topK:  { type: 'number', description: 'Maximum number of results to return (default 5)' },
        folder: {
          type: 'string',
          description: 'Limit the search to this folder (e.g. "Projects/Web"). Empty = entire vault.',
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
        ? `No indexed content found in folder "${folder}". Use get_folder_tree or list_folder.`
        : 'The vault index is empty.';
    }

    let results: Array<VaultChunk & { score: number }>;
    const { embeddings } = await this.embedProvider.embed([query]);
    if (embeddings[0]?.length) {
      results = VectorSearch.search(embeddings[0], query, scoped, Number(topK));
    } else {
      results = VectorSearch.tfidfSearch(query, scoped, Number(topK));
    }

    if (results.length === 0) return 'No results found.';

    return results.map((r, i) => {
      const heading = r.headingPath.join(' > ');
      return `[${i + 1}] ${r.filePath}${heading ? ` > ${heading}` : ''} (score: ${r.score.toFixed(3)})\n${r.content.slice(0, 300)}...`;
    }).join('\n\n---\n\n');
  }
}
