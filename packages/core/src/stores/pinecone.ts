import type { RetrievedChunk, SearchOptions, VectorRecord, VectorStore } from "../types.js";
import { assertPresent } from "../util/errors.js";
import { assertKeyNotInBrowser } from "../util/environment.js";
import { fetchJson } from "../util/http.js";
import { round } from "../retrieval/keyword.js";

export interface PineconeStoreOptions {
  /** Full index host, e.g. `https://my-index-abc123.svc.us-east-1-aws.pinecone.io`. */
  indexHost: string;
  apiKey: string;
  namespace?: string;
}

/** Pinecone serverless via the data-plane REST API. */
export class PineconeStore implements VectorStore {
  readonly name = "pinecone";
  private readonly base: string;

  constructor(private readonly options: PineconeStoreOptions) {
    assertPresent(options.indexHost, "PineconeStore requires an indexHost.");
    assertPresent(options.apiKey, "PineconeStore requires an apiKey.");
    assertKeyNotInBrowser("PineconeStore", options.apiKey);
    this.base = options.indexHost.replace(/\/$/, "");
  }

  private headers(): Record<string, string> {
    return { "api-key": this.options.apiKey, "x-pinecone-api-version": "2024-10" };
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    if (!records.length) return;
    await fetchJson<unknown>(`${this.base}/vectors/upsert`, {
      headers: this.headers(),
      body: {
        ...(this.options.namespace ? { namespace: this.options.namespace } : {}),
        vectors: records.map((r) => ({
          id: r.id,
          values: r.embedding,
          metadata: { text: r.text, ...(r.source ? { source: r.source } : {}), ...(r.metadata ?? {}) },
        })),
      },
    });
  }

  async search(embedding: number[], options: SearchOptions): Promise<RetrievedChunk[]> {
    const data = await fetchJson<{
      matches?: { id: string; score: number; metadata?: Record<string, unknown> }[];
    }>(`${this.base}/query`, {
      headers: this.headers(),
      body: {
        ...(this.options.namespace ? { namespace: this.options.namespace } : {}),
        vector: embedding,
        topK: options.topK,
        includeMetadata: true,
        ...(options.filter ? { filter: toPineconeFilter(options.filter) } : {}),
      },
      signal: options.signal,
    });

    const minScore = options.minScore ?? 0;
    return (data.matches ?? [])
      .filter((m) => m.score >= minScore)
      .map((m, i) => {
        const { text, source, ...metadata } = (m.metadata ?? {}) as {
          text?: string;
          source?: string;
        } & Record<string, unknown>;
        return { id: m.id, text: text ?? "", source, metadata, n: i + 1, score: round(m.score) };
      });
  }

  async remove(ids: string[]): Promise<void> {
    await fetchJson<unknown>(`${this.base}/vectors/delete`, {
      headers: this.headers(),
      body: { ids, ...(this.options.namespace ? { namespace: this.options.namespace } : {}) },
    });
  }
}

function toPineconeFilter(filter: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(filter).map(([k, v]) => [k, { $eq: v }]));
}
