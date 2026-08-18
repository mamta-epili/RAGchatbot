import { RagError } from "./errors.js";

export interface FetchJsonOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Retries on 429 / 5xx with exponential backoff. */
  retries?: number;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thin fetch wrapper: JSON in, JSON out, retries, timeouts, uniform errors. */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const { method = "POST", headers = {}, body, signal, retries = 2, timeoutMs = 60_000 } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const retryable = res.status === 429 || res.status >= 500;
        const err = new RagError(
          retryable ? "upstream_unavailable" : "upstream_error",
          `Request to ${new URL(url).host} failed (${res.status}): ${text.slice(0, 500)}`,
          { status: res.status },
        );
        if (retryable && attempt < retries) {
          lastError = err;
          await sleep(2 ** attempt * 400);
          continue;
        }
        throw err;
      }

      return (await res.json()) as T;
    } catch (e) {
      if (signal?.aborted) throw new RagError("aborted", "Request was cancelled.");
      if (e instanceof RagError) throw e;
      lastError = e;
      if (attempt < retries) {
        await sleep(2 ** attempt * 400);
        continue;
      }
      throw new RagError("network", `Network request failed: ${String(e)}`, { cause: e });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  throw new RagError("network", `Network request failed: ${String(lastError)}`, { cause: lastError });
}

/** Iterate a `text/event-stream` response as decoded `data:` payloads. */
export async function* sseStream(
  url: string,
  options: FetchJsonOptions = {},
): AsyncIterable<string> {
  const { method = "POST", headers = {}, body, signal } = options;
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json", accept: "text/event-stream", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new RagError("upstream_error", `Stream failed (${res.status}): ${text.slice(0, 500)}`, {
      status: res.status,
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\n\n/);
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      for (const line of frame.split("\n")) {
        if (line.startsWith("data:")) yield line.slice(5).trim();
      }
    }
  }
}
