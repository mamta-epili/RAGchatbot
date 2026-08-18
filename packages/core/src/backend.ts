import type { AskRequest, AskResult, RagClient, StreamEvent } from "./types.js";
import { fetchJson, sseStream } from "./util/http.js";

export interface HttpBackendOptions {
  /** POST endpoint that runs the pipeline server-side and returns an `AskResult`. */
  url: string;
  /** Optional SSE endpoint. Defaults to `${url}/stream` when `stream` is used. */
  streamUrl?: string;
  /** Static headers, e.g. `{ authorization: "Bearer ..." }`. */
  headers?: Record<string, string>;
  /** Per-request headers — use for short-lived user tokens. */
  getHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  timeoutMs?: number;
  /** Reshape the outgoing body if your endpoint expects a different schema. */
  mapRequest?: (request: AskRequest) => unknown;
  /** Reshape the response if your endpoint returns a different schema. */
  mapResponse?: (raw: unknown) => AskResult;
}

/**
 * Production-safe client: the browser only talks to *your* server, which holds
 * the provider keys and runs `RagEngine`. Drop-in replacement for `RagEngine`
 * anywhere a `RagClient` is accepted.
 */
export class HttpBackend implements RagClient {
  constructor(private readonly options: HttpBackendOptions) {}

  private async headers(): Promise<Record<string, string>> {
    return { ...this.options.headers, ...((await this.options.getHeaders?.()) ?? {}) };
  }

  private body(request: AskRequest): unknown {
    if (this.options.mapRequest) return this.options.mapRequest(request);
    const { signal: _signal, ...rest } = request;
    return rest;
  }

  async ask(request: AskRequest): Promise<AskResult> {
    const raw = await fetchJson<unknown>(this.options.url, {
      headers: await this.headers(),
      body: this.body(request),
      signal: request.signal,
      timeoutMs: this.options.timeoutMs ?? 60_000,
    });
    return this.options.mapResponse ? this.options.mapResponse(raw) : normalizeResult(raw);
  }

  async *askStream(request: AskRequest): AsyncIterable<StreamEvent> {
    const url = this.options.streamUrl ?? `${this.options.url.replace(/\/$/, "")}/stream`;
    for await (const data of sseStream(url, {
      headers: await this.headers(),
      body: this.body(request),
      signal: request.signal,
    })) {
      if (!data || data === "[DONE]") continue;
      try {
        yield JSON.parse(data) as StreamEvent;
      } catch {
        yield { type: "token", token: data };
      }
    }
  }
}

/** Tolerant coercion so a hand-rolled endpoint doesn't have to be exact. */
export function normalizeResult(raw: unknown): AskResult {
  const r = (raw ?? {}) as Partial<AskResult> & { error?: string; text?: string };
  if (r.error) throw new Error(r.error);
  return {
    answer: r.answer ?? r.text ?? "",
    blocked: Boolean(r.blocked),
    blockedBy: r.blockedBy,
    events: r.events ?? [],
    retrieved: (r.retrieved ?? []).map((c, i) => ({ ...c, n: c.n ?? i + 1, score: c.score ?? 0 })),
    timings: r.timings,
  };
}
