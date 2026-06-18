import type { VaultChunk } from '../types';

export type ScoredChunk = VaultChunk & { score: number };

const NAME_MATCH_WEIGHT = 0.5;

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

  static search(queryEmbedding: number[], query: string, chunks: VaultChunk[], topK: number): ScoredChunk[] {
    const queryTerms = this.tokenize(query);
    return chunks
      .filter(c => c.embedding && c.embedding.length > 0)
      .map(c => {
        const sem = this.cosineSimilarity(queryEmbedding, c.embedding!);
        const score = sem + this.nameMatchScore(queryTerms, c) * NAME_MATCH_WEIGHT;
        return { ...c, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  static tfidfSearch(query: string, chunks: VaultChunk[], topK: number): ScoredChunk[] {
    const queryTerms = this.tokenize(query);
    if (queryTerms.length === 0) return [];

    const docFreq = new Map<string, number>();
    const tokenizedDocs = chunks.map(c => {
      const terms = [...this.tokenize(c.content), ...this.nameTokens(c)];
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

  // Tokens from the file path (folder segments + file name) and heading path,
  // so notes can be found by their location/name even if the body doesn't mention it.
  private static nameTokens(chunk: VaultChunk): string[] {
    const path = chunk.filePath.replace(/\.md$/i, '').replace(/\//g, ' ');
    return this.tokenize(`${path} ${chunk.headingPath.join(' ')}`);
  }

  // Fraction of query terms (0..1) that match the chunk's name/path tokens.
  private static nameMatchScore(queryTerms: string[], chunk: VaultChunk): number {
    if (queryTerms.length === 0) return 0;
    const tokens = new Set(this.nameTokens(chunk));
    let hits = 0;
    for (const t of queryTerms) if (tokens.has(t)) hits++;
    return hits / queryTerms.length;
  }
}
