import type { EmbeddingProvider, GenerateRequest, LLMProvider } from "../types.js";
import { RagError, assertPresent } from "../util/errors.js";
import { assertKeyNotInBrowser } from "../util/environment.js";
import { fetchJson } from "../util/http.js";
import { l2normalize } from "../util/vector.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  /** Route through your own proxy path instead of Google directly. */
  headers?: Record<string, string>;
}

/** Gemini chat model (default: gemini-2.5-flash). */
export class GeminiLLM implements LLMProvider {
  readonly name = "gemini";
  readonly model: string;
  private readonly base: string;

  constructor(private readonly options: GeminiOptions) {
    assertPresent(options.apiKey, "GeminiLLM requires an apiKey.");
    assertKeyNotInBrowser("GeminiLLM", options.apiKey);
    this.model = options.model ?? "gemini-2.5-flash";
    this.base = options.baseUrl ?? BASE;
  }

  private payload(request: GenerateRequest) {
    return {
      ...(request.system ? { system_instruction: { parts: [{ text: request.system }] } } : {}),
      contents: request.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        temperature: request.temperature ?? 0.2,
        maxOutputTokens: request.maxTokens ?? 1024,
      },
    };
  }

  async generate(request: GenerateRequest): Promise<string> {
    const data = await fetchJson<{
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    }>(`${this.base}/models/${this.model}:generateContent`, {
      headers: { "x-goog-api-key": this.options.apiKey, ...this.options.headers },
      body: this.payload(request),
      signal: request.signal,
    });

    return (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
  }

  async *stream(request: GenerateRequest): AsyncIterable<string> {
    const res = await fetch(
      `${this.base}/models/${this.model}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.options.apiKey,
          ...this.options.headers,
        },
        body: JSON.stringify(this.payload(request)),
        signal: request.signal,
      },
    );
    if (!res.ok || !res.body) {
      throw new RagError("upstream_error", `Gemini stream failed (${res.status}).`, { status: res.status });
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const chunk = JSON.parse(raw) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
          const text = (chunk.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
          if (text) yield text;
        } catch {
          /* ignore keep-alive frames */
        }
      }
    }
  }
}

export interface GeminiEmbeddingOptions extends GeminiOptions {
  /** 768 / 1536 / 3072. 1536 stays inside pgvector's HNSW limit. */
  dimensions?: number;
}

/** Gemini embeddings (default: gemini-embedding-001 @ 1536 dims, L2-normalised). */
export class GeminiEmbeddings implements EmbeddingProvider {
  readonly name = "gemini-embedding";
  readonly dimensions: number;
  private readonly model: string;
  private readonly base: string;

  constructor(private readonly options: GeminiEmbeddingOptions) {
    assertPresent(options.apiKey, "GeminiEmbeddings requires an apiKey.");
    assertKeyNotInBrowser("GeminiEmbeddings", options.apiKey);
    this.model = options.model ?? "gemini-embedding-001";
    this.dimensions = options.dimensions ?? 1536;
    this.base = options.baseUrl ?? BASE;
  }

  async embed(
    texts: string[],
    options?: { taskType?: "document" | "query"; signal?: AbortSignal },
  ): Promise<number[][]> {
    const taskType = options?.taskType === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT";
    const data = await fetchJson<{ embeddings?: { values?: number[] }[] }>(
      `${this.base}/models/${this.model}:batchEmbedContents`,
      {
        headers: { "x-goog-api-key": this.options.apiKey, ...this.options.headers },
        body: {
          requests: texts.map((text) => ({
            model: `models/${this.model}`,
            content: { parts: [{ text }] },
            taskType,
            outputDimensionality: this.dimensions,
          })),
        },
        signal: options?.signal,
      },
    );

    const vectors = (data.embeddings ?? []).map((e) => e.values ?? []);
    if (vectors.length !== texts.length) {
      throw new RagError("embedding", `Gemini returned ${vectors.length} embeddings for ${texts.length} inputs.`);
    }
    // gemini-embedding-001 does not normalise sub-3072 vectors; cosine search
    // requires unit length, so normalise here.
    return vectors.map(l2normalize);
  }
}
