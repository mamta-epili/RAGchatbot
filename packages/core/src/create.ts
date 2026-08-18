import { RagEngine, type RagEngineOptions } from "./engine.js";
import { HttpBackend, type HttpBackendOptions } from "./backend.js";
import { Ingestor, chunkDocuments, type SourceDocument } from "./ingest.js";
import { KeywordRetriever } from "./retrieval/keyword.js";
import { VectorRetriever } from "./retrieval/vector.js";
import { HybridRetriever } from "./retrieval/hybrid.js";
import { MemoryVectorStore } from "./stores/memory.js";
import { GeminiEmbeddings, GeminiLLM } from "./providers/gemini.js";
import { OpenAIEmbeddings, OpenAILLM } from "./providers/openai.js";
import { AnthropicLLM } from "./providers/anthropic.js";
import type {
  EmbeddingProvider,
  LLMProvider,
  RagClient,
  Retriever,
  VectorStore,
} from "./types.js";
import type { DefaultGuardrailOptions } from "./guardrails/builtins.js";
import type { SystemPromptOptions } from "./prompt.js";
import { RagError } from "./util/errors.js";

export type ProviderName = "gemini" | "openai" | "anthropic" | "openai-compatible";

export interface ProviderConfig {
  provider: ProviderName;
  apiKey: string;
  /** Chat model id. Sensible default per provider. */
  model?: string;
  /** Embedding model id. Ignored for Anthropic (it has no embedding API). */
  embeddingModel?: string;
  embeddingDimensions?: number;
  /** Override the API host — proxies, Azure, Ollama, Groq, OpenRouter. */
  baseUrl?: string;
}

export interface CreateRagOptions {
  /** BYO key config, or fully constructed provider objects. */
  llm?: ProviderConfig | LLMProvider;
  /** Defaults to the embedding model implied by `llm`. */
  embeddings?: ProviderConfig | EmbeddingProvider | false;
  /** Where vectors live. Defaults to an in-memory store. */
  store?: VectorStore;
  /** Supply a retriever directly and `store`/`embeddings` are ignored. */
  retriever?: Retriever;
  /**
   * Seed documents. With embeddings configured they are chunked + embedded into
   * `store`; without, they power a keyword-only retriever (no API key needed).
   */
  documents?: SourceDocument[];
  /** Add lexical retrieval alongside vector search (recommended). */
  hybrid?: boolean;
  prompt?: SystemPromptOptions;
  guardrails?: DefaultGuardrailOptions;
  topK?: number;
  minScore?: number;
  historyLimit?: number;
  temperature?: number;
  maxTokens?: number;
  onGuardrailEvent?: RagEngineOptions["onGuardrailEvent"];
}

export interface CreatedRag {
  client: RagEngine;
  retriever: Retriever;
  store?: VectorStore;
  embeddings?: EmbeddingProvider;
  /** Present when embeddings are configured; adds documents at runtime. */
  ingest?: (documents: SourceDocument[]) => Promise<{ documents: number; chunks: number }>;
  /** Resolves once seed documents have been indexed. */
  ready: Promise<void>;
}

function buildLLM(config: ProviderConfig): LLMProvider {
  switch (config.provider) {
    case "gemini":
      return new GeminiLLM({ apiKey: config.apiKey, model: config.model, baseUrl: config.baseUrl });
    case "anthropic":
      return new AnthropicLLM({
        apiKey: config.apiKey,
        model: config.model,
        baseUrl: config.baseUrl,
      });
    case "openai":
    case "openai-compatible":
      return new OpenAILLM({ apiKey: config.apiKey, model: config.model, baseUrl: config.baseUrl });
    default:
      throw new RagError("config", `Unknown provider: ${String(config.provider)}`);
  }
}

function buildEmbeddings(config: ProviderConfig): EmbeddingProvider {
  switch (config.provider) {
    case "gemini":
      return new GeminiEmbeddings({
        apiKey: config.apiKey,
        model: config.embeddingModel,
        dimensions: config.embeddingDimensions,
        baseUrl: config.baseUrl,
      });
    case "openai":
    case "openai-compatible":
      return new OpenAIEmbeddings({
        apiKey: config.apiKey,
        model: config.embeddingModel,
        dimensions: config.embeddingDimensions,
        baseUrl: config.baseUrl,
      });
    case "anthropic":
      throw new RagError(
        "config",
        "Anthropic has no embedding API. Pair `llm: { provider: 'anthropic' }` with `embeddings: { provider: 'openai' | 'gemini', ... }`, or omit embeddings to use keyword retrieval.",
      );
    default:
      throw new RagError("config", `Unknown embedding provider: ${String(config.provider)}`);
  }
}

const isProviderConfig = (v: unknown): v is ProviderConfig =>
  typeof v === "object" && v !== null && "provider" in v && "apiKey" in v;

/**
 * One-call setup covering the common cases.
 *
 * **Server-side only.** This builds the full pipeline, which means it holds your
 * provider key — constructing it in a browser throws. Browsers should use
 * `createRagClient({ url })` to reach a server that calls this.
 *
 * ```ts
 * const { client, ready } = createRag({
 *   llm: { provider: "openai", apiKey: KEY },
 *   documents: docs,
 *   prompt: { topic: "the Helios e-bike manual" },
 * });
 * await ready;
 * const { answer, retrieved } = await client.ask({ question: "What's the range?" });
 * ```
 */
export function createRag(options: CreateRagOptions): CreatedRag {
  const llm = isProviderConfig(options.llm)
    ? buildLLM(options.llm)
    : (options.llm as LLMProvider | undefined);
  if (!llm) throw new RagError("config", "createRag needs an `llm` (provider config or LLMProvider).");

  let embeddings: EmbeddingProvider | undefined;
  if (options.embeddings === false) {
    embeddings = undefined;
  } else if (isProviderConfig(options.embeddings)) {
    embeddings = buildEmbeddings(options.embeddings);
  } else if (options.embeddings) {
    embeddings = options.embeddings as EmbeddingProvider;
  } else if (isProviderConfig(options.llm) && options.llm.provider !== "anthropic") {
    embeddings = buildEmbeddings(options.llm);
  }

  const store = options.store ?? (embeddings ? new MemoryVectorStore() : undefined);
  const seeds = options.documents ?? [];

  let retriever: Retriever;
  let ready: Promise<void> = Promise.resolve();
  let ingest: CreatedRag["ingest"];

  if (options.retriever) {
    retriever = options.retriever;
  } else if (embeddings && store) {
    const vector = new VectorRetriever(embeddings, store);
    const ingestor = new Ingestor(embeddings, store);
    ingest = (documents) => ingestor.ingest(documents);

    if (options.hybrid ?? true) {
      const keyword = new KeywordRetriever(chunkDocuments(seeds));
      retriever = new HybridRetriever([vector, keyword]);
      ingest = async (documents) => {
        keyword.add(chunkDocuments(documents));
        return ingestor.ingest(documents);
      };
    } else {
      retriever = vector;
    }

    if (seeds.length) ready = ingestor.ingest(seeds).then(() => undefined);
  } else {
    // No embeddings: keyword-only. Fully offline retrieval, no key required.
    retriever = new KeywordRetriever(chunkDocuments(seeds));
  }

  const client = new RagEngine({
    retriever,
    llm,
    guardrailOptions: options.guardrails,
    prompt: options.prompt,
    topK: options.topK,
    minScore: options.minScore,
    historyLimit: options.historyLimit,
    temperature: options.temperature,
    maxTokens: options.maxTokens,
    onGuardrailEvent: options.onGuardrailEvent,
  });

  return { client, retriever, store, embeddings, ingest, ready };
}

/** Talk to your own server instead of a provider. The production default. */
export function createRagClient(options: HttpBackendOptions): RagClient {
  return new HttpBackend(options);
}
