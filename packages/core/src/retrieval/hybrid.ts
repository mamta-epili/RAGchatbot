import type { RetrievedChunk, Retriever } from "../types.js";
import { round } from "./keyword.js";

export interface HybridOptions {
  /** Per-retriever weight, same order as `retrievers`. Defaults to equal weights. */
  weights?: number[];
  /** Candidates pulled from each retriever before fusion. */
  candidatesPerRetriever?: number;
}

/**
 * Reciprocal-rank fusion over several retrievers. Combining dense (semantic)
 * and lexical (keyword) retrieval reliably beats either one alone, especially
 * for product names, codes and other rare tokens embeddings tend to blur.
 */
export class HybridRetriever implements Retriever {
  readonly name: string;
  private readonly weights: number[];
  private readonly candidates: number;

  constructor(
    private readonly retrievers: Retriever[],
    options: HybridOptions = {},
  ) {
    if (!retrievers.length) throw new Error("HybridRetriever needs at least one retriever.");
    this.weights = options.weights ?? retrievers.map(() => 1);
    this.candidates = options.candidatesPerRetriever ?? 10;
    this.name = `hybrid(${retrievers.map((r) => r.name).join("+")})`;
  }

  async retrieve(
    query: string,
    options: { topK?: number; minScore?: number; filter?: Record<string, unknown>; signal?: AbortSignal } = {},
  ): Promise<RetrievedChunk[]> {
    const K = 60; // RRF damping constant
    const lists = await Promise.all(
      this.retrievers.map((r) =>
        r
          .retrieve(query, { ...options, topK: this.candidates, minScore: 0 })
          .catch(() => [] as RetrievedChunk[]),
      ),
    );

    const fused = new Map<string, { chunk: RetrievedChunk; score: number; best: number }>();
    lists.forEach((list, li) => {
      const weight = this.weights[li] ?? 1;
      list.forEach((chunk, rank) => {
        const key = chunk.id ?? `${chunk.source ?? ""}::${chunk.text.slice(0, 120)}`;
        const contribution = weight / (K + rank + 1);
        const existing = fused.get(key);
        if (existing) {
          existing.score += contribution;
          existing.best = Math.max(existing.best, chunk.score);
        } else {
          fused.set(key, { chunk, score: contribution, best: chunk.score });
        }
      });
    });

    const ranked = [...fused.values()].sort((a, b) => b.score - a.score);
    const minScore = options.minScore ?? 0;

    return ranked
      // Fused RRF scores are not comparable to similarities, so threshold on the
      // best raw score any retriever gave the chunk.
      .filter((r) => r.best >= minScore)
      .slice(0, options.topK ?? 5)
      .map((r, i) => ({ ...r.chunk, n: i + 1, score: round(r.best) }));
  }
}
