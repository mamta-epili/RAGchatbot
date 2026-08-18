import type { EmbeddingProvider, RetrievedChunk, Retriever, VectorStore } from "../types.js";
import { RagError } from "../util/errors.js";

/** Embeds the question with `embedder`, then searches `store`. */
export class VectorRetriever implements Retriever {
  readonly name: string;

  constructor(
    private readonly embedder: EmbeddingProvider,
    private readonly store: VectorStore,
  ) {
    this.name = `vector(${embedder.name}->${store.name})`;
  }

  async retrieve(
    query: string,
    options: { topK?: number; minScore?: number; filter?: Record<string, unknown>; signal?: AbortSignal } = {},
  ): Promise<RetrievedChunk[]> {
    const [embedding] = await this.embedder.embed([query], {
      taskType: "query",
      signal: options.signal,
    });
    if (!embedding) throw new RagError("embedding", "Embedding provider returned no vector.");

    const hits = await this.store.search(embedding, {
      topK: options.topK ?? 5,
      minScore: options.minScore,
      filter: options.filter,
      signal: options.signal,
    });
    return hits.map((h, i) => ({ ...h, n: i + 1 }));
  }
}
