import type { RetrievedChunk, SearchOptions, VectorRecord, VectorStore } from "../types.js";
import { cosineSimilarity } from "../util/vector.js";
import { matchesFilter, round } from "../retrieval/keyword.js";

/**
 * Exhaustive in-process cosine search. No infrastructure, so it is ideal for
 * tests, demos and knowledge bases up to a few thousand chunks. Beyond that,
 * swap in `SupabaseVectorStore`, `QdrantStore` or `PineconeStore`.
 */
export class MemoryVectorStore implements VectorStore {
  readonly name = "memory";
  private records = new Map<string, VectorRecord>();

  constructor(records: VectorRecord[] = []) {
    for (const r of records) this.records.set(r.id, r);
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    for (const r of records) this.records.set(r.id, r);
  }

  async search(embedding: number[], options: SearchOptions): Promise<RetrievedChunk[]> {
    const minScore = options.minScore ?? 0;
    return [...this.records.values()]
      .filter((r) => matchesFilter(r, options.filter))
      .map((r) => ({ r, score: cosineSimilarity(embedding, r.embedding) }))
      .filter((s) => s.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, options.topK)
      .map((s, i) => ({
        id: s.r.id,
        text: s.r.text,
        source: s.r.source,
        metadata: s.r.metadata,
        n: i + 1,
        score: round(s.score),
      }));
  }

  async remove(ids: string[]): Promise<void> {
    for (const id of ids) this.records.delete(id);
  }

  async clear(): Promise<void> {
    this.records.clear();
  }

  get size(): number {
    return this.records.size;
  }

  /** Serialise the index so a build step can ship it as a static JSON file. */
  toJSON(): VectorRecord[] {
    return [...this.records.values()];
  }

  static fromJSON(records: VectorRecord[]): MemoryVectorStore {
    return new MemoryVectorStore(records);
  }
}
