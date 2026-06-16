import type { LLMProvider } from '../api/base';

export type EmbedMethod = 'api' | 'transformers' | 'tfidf';

export class EmbeddingProvider {
  private transformersPipeline: ((texts: string[], opts: object) => Promise<{ tolist: () => number[][] }>) | null = null;
  private embedProvider: LLMProvider | null;

  constructor(
    private chatProvider: LLMProvider | null,
    private model: string,
    dedicatedProvider?: LLMProvider | null,
  ) {
    this.embedProvider = dedicatedProvider !== undefined ? dedicatedProvider : chatProvider;
  }

  updateProvider(
    chatProvider: LLMProvider | null,
    model: string,
    dedicatedProvider?: LLMProvider | null,
  ): void {
    this.chatProvider = chatProvider;
    this.model = model;
    this.embedProvider = dedicatedProvider !== undefined ? dedicatedProvider : chatProvider;
  }

  async embed(texts: string[]): Promise<{ embeddings: number[][]; method: EmbedMethod }> {
    const provider = this.embedProvider ?? this.chatProvider;
    if (provider && this.model) {
      try {
        const embeddings = await provider.embed(texts, this.model);
        if (embeddings.length > 0) return { embeddings, method: 'api' };
      } catch {
        // fall through
      }
    }

    try {
      const embeddings = await this.embedWithTransformers(texts);
      return { embeddings, method: 'transformers' };
    } catch {
      // fall through
    }

    return { embeddings: texts.map(() => []), method: 'tfidf' };
  }

  private async embedWithTransformers(texts: string[]): Promise<number[][]> {
    if (!this.transformersPipeline) {
      const mod = await import('@xenova/transformers') as { pipeline: (task: string, model: string) => Promise<unknown> };
      this.transformersPipeline = await mod.pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2') as typeof this.transformersPipeline;
    }
    const result = await this.transformersPipeline!(texts, { pooling: 'mean', normalize: true });
    return result.tolist();
  }
}
