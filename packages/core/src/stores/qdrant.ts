import type { RetrievedChunk, SearchOptions, VectorRecord, VectorStore } from "../types.js";
import { assertPresent } from "../util/errors.js";
import { assertKeyNotInBrowser } from "../util/environment.js";
import { fetchJson } from "../util/http.js";
import { round } from "../retrieval/keyword.js";

export interface QdrantStoreOptions {
  url: string;
  apiKey?: string;
  collection: string;
}

/** Qdrant (cloud or self-hosted) over its REST API. */
export class QdrantStore implements VectorStore {
  readonly name = "qdrant";
  private readonly base: string;

  constructor(private readonly options: QdrantStoreOptions) {
    assertPresent(options.url, "QdrantStore requires a url.");
    assertPresent(options.collection, "QdrantStore requires a collection name.");
    assertKeyNotInBrowser("QdrantStore", options.apiKey);
    this.base = options.url.replace(/\/$/, "");
  }

  private headers(): Record<string, string> {
    return this.options.apiKey ? { "api-key": this.options.apiKey } : {};
  }

  /** Create the collection if it does not exist yet. Safe to call repeatedly. */
  async ensureCollection(dimensions: number, distance: "Cosine" | "Dot" | "Euclid" = "Cosine"): Promise<void> {
    await fetchJson<unknown>(`${this.base}/collections/${this.options.collection}`, {
      method: "PUT",
      headers: this.headers(),
      body: { vectors: { size: dimensions, distance } },
    }).catch(() => undefined);
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    if (!records.length) return;
    await fetchJson<unknown>(
      `${this.base}/collections/${this.options.collection}/points?wait=true`,
      {
        method: "PUT",
        headers: this.headers(),
        body: {
          points: records.map((r) => ({
            // Qdrant ids must be uint64 or UUID, so hash arbitrary string ids.
            id: uuidFromString(r.id),
            vector: r.embedding,
            payload: { text: r.text, source: r.source ?? null, originalId: r.id, ...(r.metadata ?? {}) },
          })),
        },
      },
    );
  }

  async search(embedding: number[], options: SearchOptions): Promise<RetrievedChunk[]> {
    const filter = options.filter
      ? {
          must: Object.entries(options.filter).map(([key, value]) => ({ key, match: { value } })),
        }
      : undefined;

    const data = await fetchJson<{
      result?: { id: string | number; score: number; payload?: Record<string, unknown> }[];
    }>(`${this.base}/collections/${this.options.collection}/points/search`, {
      headers: this.headers(),
      body: {
        vector: embedding,
        limit: options.topK,
        with_payload: true,
        ...(options.minScore ? { score_threshold: options.minScore } : {}),
        ...(filter ? { filter } : {}),
      },
      signal: options.signal,
    });

    return (data.result ?? []).map((p, i) => {
      const payload = p.payload ?? {};
      const { text, source, originalId, ...metadata } = payload as {
        text?: string;
        source?: string;
        originalId?: string;
      } & Record<string, unknown>;
      return {
        id: originalId ?? String(p.id),
        text: text ?? "",
        source,
        metadata,
        n: i + 1,
        score: round(p.score),
      };
    });
  }
}

/** Deterministic UUIDv5-ish id derived from a string (FNV-1a, no deps). */
function uuidFromString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    h1 = (h1 ^ input.charCodeAt(i)) * 0x01000193 >>> 0;
    h2 = (h2 + input.charCodeAt(i) * (i + 131)) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  const a = hex(h1);
  const b = hex(h2);
  const c = hex((h1 ^ h2) >>> 0);
  const d = hex((h1 + h2) >>> 0);
  return `${a}-${b.slice(0, 4)}-${b.slice(4)}-${c.slice(0, 4)}-${c.slice(4)}${d}`;
}
