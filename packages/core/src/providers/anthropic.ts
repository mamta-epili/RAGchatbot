import type { GenerateRequest, LLMProvider } from "../types.js";
import { assertPresent } from "../util/errors.js";
import { fetchJson, sseStream } from "../util/http.js";

export interface AnthropicOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  version?: string;
  /**
   * Required when calling Anthropic straight from a browser. Only do this in
   * local demos — a key shipped to a browser is a public key.
   */
  allowBrowser?: boolean;
  headers?: Record<string, string>;
}

/** Anthropic Messages API (default: claude-sonnet-5). */
export class AnthropicLLM implements LLMProvider {
  readonly name = "anthropic";
  readonly model: string;
  private readonly base: string;

  constructor(private readonly options: AnthropicOptions) {
    assertPresent(options.apiKey, "AnthropicLLM requires an apiKey.");
    this.model = options.model ?? "claude-sonnet-5";
    this.base = (options.baseUrl ?? "https://api.anthropic.com/v1").replace(/\/$/, "");
  }

  private headers(): Record<string, string> {
    return {
      "x-api-key": this.options.apiKey,
      "anthropic-version": this.options.version ?? "2023-06-01",
      ...(this.options.allowBrowser ? { "anthropic-dangerous-direct-browser-access": "true" } : {}),
      ...this.options.headers,
    };
  }

  private payload(request: GenerateRequest, stream: boolean) {
    return {
      model: this.model,
      stream,
      max_tokens: request.maxTokens ?? 1024,
      temperature: request.temperature ?? 0.2,
      ...(request.system ? { system: request.system } : {}),
      messages: request.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content })),
    };
  }

  async generate(request: GenerateRequest): Promise<string> {
    const data = await fetchJson<{ content?: { type: string; text?: string }[] }>(
      `${this.base}/messages`,
      { headers: this.headers(), body: this.payload(request, false), signal: request.signal },
    );
    return (data.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("")
      .trim();
  }

  async *stream(request: GenerateRequest): AsyncIterable<string> {
    for await (const data of sseStream(`${this.base}/messages`, {
      headers: this.headers(),
      body: this.payload(request, true),
      signal: request.signal,
    })) {
      if (!data) continue;
      try {
        const event = JSON.parse(data) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (event.type === "content_block_delta" && event.delta?.text) yield event.delta.text;
      } catch {
        /* ignore */
      }
    }
  }
}
