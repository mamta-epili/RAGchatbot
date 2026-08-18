import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicLLM, GeminiEmbeddings, GeminiLLM, OpenAIEmbeddings, OpenAILLM } from "../src/providers/index.js";
import { PineconeStore, QdrantStore, SupabaseVectorStore } from "../src/stores/index.js";
import { createRag } from "../src/create.js";
import { createRagClient } from "../src/create.js";
import { isBrowser } from "../src/util/environment.js";
import { RagError } from "../src/util/errors.js";

/** Make the process look like a browser tab to the guard. */
function pretendBrowser(): void {
  vi.stubGlobal("window", { location: { href: "https://example.test/" } });
  vi.stubGlobal("document", { title: "test" });
}

afterEach(() => vi.unstubAllGlobals());

describe("isBrowser", () => {
  it("is false in Node", () => {
    expect(isBrowser()).toBe(false);
  });

  it("is true once window and document exist", () => {
    pretendBrowser();
    expect(isBrowser()).toBe(true);
  });

  it("stays false in an edge runtime (fetch but no document)", () => {
    vi.stubGlobal("window", undefined);
    expect(isBrowser()).toBe(false);
  });
});

describe("API keys are refused in a browser", () => {
  const cases: [string, () => unknown][] = [
    ["GeminiLLM", () => new GeminiLLM({ apiKey: "AIzaSECRET" })],
    ["GeminiEmbeddings", () => new GeminiEmbeddings({ apiKey: "AIzaSECRET" })],
    ["OpenAILLM", () => new OpenAILLM({ apiKey: "sk-SECRET" })],
    ["OpenAIEmbeddings", () => new OpenAIEmbeddings({ apiKey: "sk-SECRET" })],
    ["AnthropicLLM", () => new AnthropicLLM({ apiKey: "sk-ant-SECRET" })],
    ["SupabaseVectorStore", () => new SupabaseVectorStore({ url: "https://x.supabase.co", apiKey: "eyJSECRET" })],
    ["QdrantStore", () => new QdrantStore({ url: "https://x", collection: "c", apiKey: "SECRET" })],
    ["PineconeStore", () => new PineconeStore({ indexHost: "https://x", apiKey: "SECRET" })],
  ];

  it.each(cases)("%s throws in a browser", (_name, construct) => {
    pretendBrowser();
    expect(construct).toThrow(RagError);
    expect(construct).toThrow(/inside a browser/i);
  });

  it.each(cases)("%s is fine on a server", (_name, construct) => {
    expect(construct).not.toThrow();
  });

  it("createRag refuses to build a pipeline in a browser", () => {
    pretendBrowser();
    expect(() => createRag({ llm: { provider: "openai", apiKey: "sk-SECRET" } })).toThrow(/inside a browser/i);
  });

  it("names the safe alternative in the error message", () => {
    pretendBrowser();
    try {
      new OpenAILLM({ apiKey: "sk-SECRET" });
      throw new Error("should have thrown");
    } catch (e) {
      const message = (e as Error).message;
      expect(message).toContain("createRagClient");
      expect(message).toContain("SECURITY.md");
      // The key itself must never be echoed into a log or error surface.
      expect(message).not.toContain("sk-SECRET");
    }
  });
});

describe("what browsers are still allowed to do", () => {
  it("createRagClient works in a browser — it holds no secret", () => {
    pretendBrowser();
    expect(() => createRagClient({ url: "/api/rag" })).not.toThrow();
  });

  it("an empty key is allowed, for a same-origin gateway that injects credentials", () => {
    pretendBrowser();
    expect(() => new OpenAILLM({ apiKey: "", baseUrl: "/llm" })).not.toThrow();
  });

  it("a keyless local Qdrant is allowed", () => {
    pretendBrowser();
    expect(() => new QdrantStore({ url: "http://localhost:6333", collection: "c" })).not.toThrow();
  });
});
