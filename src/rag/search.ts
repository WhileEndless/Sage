import type { VaultChunk } from '../types';

export type ScoredChunk = VaultChunk & { score: number };

export class VectorSearch {
  static cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom === 0 ? 0 : dot / denom;
  }

  static search(queryEmbedding: number[], chunks: VaultChunk[], topK: number): ScoredChunk[] {
    return chunks
      .filter(c => c.embedding && c.embedding.length > 0)
      .map(c => ({ ...c, score: this.cosineSimilarity(queryEmbedding, c.embedding!) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  static tfidfSearch(query: string, chunks: VaultChunk[], topK: number): ScoredChunk[] {
    const queryTerms = this.tokenize(query);
    if (queryTerms.length === 0) return [];

    const docFreq = new Map<string, number>();
    const tokenizedDocs = chunks.map(c => {
      const terms = this.tokenize(c.content);
      const unique = new Set(terms);
      unique.forEach(t => docFreq.set(t, (docFreq.get(t) ?? 0) + 1));
      return terms;
    });

    const N = chunks.length;
    return chunks
      .map((chunk, i) => {
        const terms = tokenizedDocs[i];
        const tf = new Map<string, number>();
        terms.forEach(t => tf.set(t, (tf.get(t) ?? 0) + 1));
        let score = 0;
        for (const term of queryTerms) {
          const termTf = (tf.get(term) ?? 0) / (terms.length || 1);
          const df = docFreq.get(term) ?? 0;
          const idf = df > 0 ? Math.log((N + 1) / df) : 0;
          score += termTf * idf;
        }
        return { ...chunk, score };
      })
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  private static tokenize(text: string): string[] {
    return text.toLowerCase().split(/[\s\p{P}]+/u).filter(t => t.length > 1);
  }
}
