import type { RetrievedChunk, SearchOptions, VectorRecord, VectorStore } from "../types.js";
import { assertPresent } from "../util/errors.js";
import { assertKeyNotInBrowser } from "../util/environment.js";
import { fetchJson } from "../util/http.js";
import { round } from "../retrieval/keyword.js";

export interface SupabaseVectorStoreOptions {
  url: string;
  /**
   * Anon key is fine for read-only search when RLS allows it. Ingestion needs
   * the service-role key and must therefore run server-side only.
   */
  apiKey: string;
  /** Table holding chunks. Default `chunks`. */
  table?: string;
  /** RPC used for similarity search. Default `match_chunks`. */
  matchFunction?: string;
  /** Column names, if your schema differs. */
  columns?: { id?: string; text?: string; embedding?: string; source?: string; metadata?: string };
}

interface MatchRow {
  id?: string;
  content?: string;
  text?: string;
  document_title?: string;
  source?: string;
  similarity?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Postgres + pgvector via the Supabase REST API — no JS client dependency, so
 * the SDK stays dependency-free and works in Deno/edge runtimes too.
 *
 * Expects the schema in `server/supabase/migrations` (a `chunks` table and a
 * `match_chunks(query_embedding, match_count, similarity_threshold)` function).
 */
export class SupabaseVectorStore implements VectorStore {
  readonly name = "supabase-pgvector";
  private readonly base: string;
  private readonly table: string;
  private readonly matchFn: string;
  private readonly col: Required<NonNullable<SupabaseVectorStoreOptions["columns"]>>;

  constructor(private readonly options: SupabaseVectorStoreOptions) {
    assertPresent(options.url, "SupabaseVectorStore requires a project url.");
    assertPresent(options.apiKey, "SupabaseVectorStore requires an apiKey.");
    // The service-role key bypasses RLS entirely, so it must never reach a browser.
    assertKeyNotInBrowser("SupabaseVectorStore", options.apiKey);
    this.base = options.url.replace(/\/$/, "");
    this.table = options.table ?? "chunks";
    this.matchFn = options.matchFunction ?? "match_chunks";
    this.col = {
      id: options.columns?.id ?? "id",
      text: options.columns?.text ?? "content",
      embedding: options.columns?.embedding ?? "embedding",
      source: options.columns?.source ?? "source",
      metadata: options.columns?.metadata ?? "metadata",
    };
  }

  private headers(): Record<string, string> {
    return {
      apikey: this.options.apiKey,
      authorization: `Bearer ${this.options.apiKey}`,
    };
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    if (!records.length) return;
    await fetchJson<unknown>(`${this.base}/rest/v1/${this.table}?on_conflict=${this.col.id}`, {
      headers: { ...this.headers(), prefer: "resolution=merge-duplicates,return=minimal" },
      body: records.map((r) => ({
        [this.col.id]: r.id,
        [this.col.text]: r.text,
        [this.col.embedding]: r.embedding,
        [this.col.source]: r.source ?? null,
        [this.col.metadata]: r.metadata ?? {},
      })),
    }).catch((e) => {
      // Supabase returns 201 with an empty body for return=minimal, which the
      // JSON parser rejects. Anything else is a real failure.
      if (e instanceof Error && /Unexpected end of JSON|JSON.parse/.test(e.message)) return;
      throw e;
    });
  }

  async search(embedding: number[], options: SearchOptions): Promise<RetrievedChunk[]> {
    const rows = await fetchJson<MatchRow[]>(`${this.base}/rest/v1/rpc/${this.matchFn}`, {
      headers: this.headers(),
      body: {
        query_embedding: embedding,
        match_count: options.topK,
        similarity_threshold: options.minScore ?? 0,
      },
      signal: options.signal,
    });

    return (rows ?? [])
      .filter((r) => !options.filter || matchesRow(r, options.filter))
      .map((r, i) => ({
        id: r.id,
        text: r.content ?? r.text ?? "",
        source: r.document_title ?? r.source,
        metadata: r.metadata,
        n: i + 1,
        score: round(r.similarity ?? 0),
      }));
  }

  async remove(ids: string[]): Promise<void> {
    const list = ids.map((id) => `"${id}"`).join(",");
    await fetchJson<unknown>(
      `${this.base}/rest/v1/${this.table}?${this.col.id}=in.(${encodeURIComponent(list)})`,
      { method: "DELETE", headers: { ...this.headers(), prefer: "return=minimal" } },
    ).catch(() => undefined);
  }
}

function matchesRow(row: MatchRow, filter: Record<string, unknown>): boolean {
  const meta = row.metadata ?? {};
  return Object.entries(filter).every(([k, v]) => meta[k] === v);
}
