import type { Chunk, RetrievedChunk, Retriever } from "../types.js";

/**
 * Zero-dependency TF-IDF retriever. Requires no API key and no database, which
 * makes it the default for demos, tests and offline use. It is also useful as
 * the lexical half of `HybridRetriever`.
 */

const STOP = new Set(
  "a an and are as at be by for from has have how i in is it its of on or that the this these those to was were what when where which who will with you your".split(
    " ",
  ),
);

const tokenize = (t: string): string[] =>
  (t.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w));

interface Indexed {
  chunk: Chunk;
  weights: Map<string, number>;
  norm: number;
}

export class KeywordRetriever implements Retriever {
  readonly name = "keyword-tfidf";
  private idf = new Map<string, number>();
  private indexed: Indexed[] = [];

  constructor(chunks: Chunk[] = []) {
    if (chunks.length) this.index(chunks);
  }

  /** Rebuild the index from scratch. */
  index(chunks: Chunk[]): void {
    const termFreqs = chunks.map((c) => {
      const tf = new Map<string, number>();
      for (const t of tokenize(`${c.source ?? ""} ${c.text}`)) tf.set(t, (tf.get(t) ?? 0) + 1);
      return tf;
    });

    const docFreq = new Map<string, number>();
    for (const tf of termFreqs) for (const t of tf.keys()) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);

    const n = chunks.length || 1;
    this.idf = new Map([...docFreq].map(([t, df]) => [t, Math.log((1 + n) / (1 + df)) + 1]));

    this.indexed = chunks.map((chunk, i) => {
      const weights = new Map<string, number>();
      let sumSq = 0;
      for (const [t, f] of termFreqs[i] as Map<string, number>) {
        const w = f * (this.idf.get(t) ?? 0);
        weights.set(t, w);
        sumSq += w * w;
      }
      return { chunk, weights, norm: Math.sqrt(sumSq) || 1 };
    });
  }

  add(chunks: Chunk[]): void {
    this.index([...this.indexed.map((i) => i.chunk), ...chunks]);
  }

  get size(): number {
    return this.indexed.length;
  }

  async retrieve(
    query: string,
    options: { topK?: number; minScore?: number; filter?: Record<string, unknown> } = {},
  ): Promise<RetrievedChunk[]> {
    const topK = options.topK ?? 5;
    const minScore = options.minScore ?? 0;

    const qtf = new Map<string, number>();
    for (const t of tokenize(query)) qtf.set(t, (qtf.get(t) ?? 0) + 1);

    let qNorm = 0;
    const qWeights = new Map<string, number>();
    for (const [t, f] of qtf) {
      const w = f * (this.idf.get(t) ?? 0);
      qWeights.set(t, w);
      qNorm += w * w;
    }
    qNorm = Math.sqrt(qNorm) || 1;

    const scored = this.indexed
      .filter((entry) => matchesFilter(entry.chunk, options.filter))
      .map((entry) => {
        let d = 0;
        for (const [t, w] of qWeights) {
          const cw = entry.weights.get(t);
          if (cw) d += w * cw;
        }
        return { chunk: entry.chunk, score: d / (qNorm * entry.norm) };
      })
      .filter((s) => s.score >= minScore && s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    return scored.map((s, i) => ({ ...s.chunk, n: i + 1, score: round(s.score) }));
  }
}

export function matchesFilter(chunk: Chunk, filter?: Record<string, unknown>): boolean {
  if (!filter) return true;
  const meta = chunk.metadata ?? {};
  return Object.entries(filter).every(([k, v]) => meta[k] === v);
}

export const round = (n: number): number => Math.round(n * 1e4) / 1e4;
