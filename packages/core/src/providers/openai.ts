import type { EmbeddingProvider, GenerateRequest, LLMProvider } from "../types.js";
import { RagError, assertPresent } from "../util/errors.js";
import { assertKeyNotInBrowser } from "../util/environment.js";
import { fetchJson, sseStream } from "../util/http.js";

export interface OpenAIOptions {
  apiKey: string;
  model?: string;
  /** Point at any OpenAI-compatible server: Ollama, Groq, OpenRouter, vLLM, LM Studio. */
  baseUrl?: string;
  organization?: string;
  headers?: Record<string, string>;
}

interface ChatCompletion {
  choices?: { message?: { content?: string } }[];
}

/**
 * OpenAI Chat Completions. Because the wire format is a de-facto standard, this
 * class also drives Groq, OpenRouter, Together, vLLM, LM Studio and Ollama —
 * just set `baseUrl` (see `openAICompatible`).
 */
export class OpenAILLM implements LLMProvider {
  readonly name = "openai";
  readonly model: string;
  private readonly base: string;

  constructor(private readonly options: OpenAIOptions) {
    assertKeyNotInBrowser("OpenAILLM", options.apiKey);
    this.model = options.model ?? "gpt-4o-mini";
    this.base = (options.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
  }

  private headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.options.apiKey}`,
      ...(this.options.organization ? { "openai-organization": this.options.organization } : {}),
      ...this.options.headers,
    };
  }

  private payload(request: GenerateRequest, stream: boolean) {
    return {
      model: this.model,
      stream,
      temperature: request.temperature ?? 0.2,
      max_tokens: request.maxTokens ?? 1024,
      messages: [
        ...(request.system ? [{ role: "system", content: request.system }] : []),
        ...request.messages,
      ],
    };
  }

  async generate(request: GenerateRequest): Promise<string> {
    const data = await fetchJson<ChatCompletion>(`${this.base}/chat/completions`, {
      headers: this.headers(),
      body: this.payload(request, false),
      signal: request.signal,
    });
    return (data.choices?.[0]?.message?.content ?? "").trim();
  }

  async *stream(request: GenerateRequest): AsyncIterable<string> {
    for await (const data of sseStream(`${this.base}/chat/completions`, {
      headers: this.headers(),
      body: this.payload(request, true),
      signal: request.signal,
    })) {
      if (!data || data === "[DONE]") continue;
      try {
        const chunk = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
        const token = chunk.choices?.[0]?.delta?.content;
        if (token) yield token;
      } catch {
        /* ignore */
      }
    }
  }
}

export interface OpenAIEmbeddingOptions extends OpenAIOptions {
  dimensions?: number;
}

/** OpenAI embeddings (default: text-embedding-3-small @ 1536 dims). */
export class OpenAIEmbeddings implements EmbeddingProvider {
  readonly name = "openai-embedding";
  readonly dimensions: number;
  private readonly model: string;
  private readonly base: string;

  constructor(private readonly options: OpenAIEmbeddingOptions) {
    assertPresent(options.apiKey, "OpenAIEmbeddings requires an apiKey.");
    assertKeyNotInBrowser("OpenAIEmbeddings", options.apiKey);
    this.model = options.model ?? "text-embedding-3-small";
    this.dimensions = options.dimensions ?? 1536;
    this.base = (options.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
  }

  async embed(texts: string[], options?: { signal?: AbortSignal }): Promise<number[][]> {
    const data = await fetchJson<{ data?: { embedding: number[]; index: number }[] }>(
      `${this.base}/embeddings`,
      {
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          ...this.options.headers,
        },
        body: { model: this.model, input: texts, dimensions: this.dimensions },
        signal: options?.signal,
      },
    );

    const rows = (data.data ?? []).slice().sort((a, b) => a.index - b.index);
    if (rows.length !== texts.length) {
      throw new RagError("embedding", `OpenAI returned ${rows.length} embeddings for ${texts.length} inputs.`);
    }
    return rows.map((r) => r.embedding);
  }
}

/**
 * Convenience wrapper for any OpenAI-shaped endpoint.
 *
 * ```ts
 * // Local Ollama, no key needed:
 * openAICompatible({ baseUrl: "http://localhost:11434/v1", model: "llama3.1", apiKey: "ollama" })
 * ```
 */
export function openAICompatible(options: OpenAIOptions): OpenAILLM {
  return new OpenAILLM({ ...options, apiKey: options.apiKey || "not-needed" });
}
