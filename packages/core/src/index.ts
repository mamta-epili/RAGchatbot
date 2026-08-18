/**
 * @guardrag/core — a bring-your-own-key RAG engine.
 *
 * Two ways in:
 *   createRag(...)        build the pipeline locally (dev, CLI, or your server)
 *   createRagClient(...)  call your own backend endpoint (production browsers)
 */

export { createRag, createRagClient, type CreateRagOptions, type CreatedRag, type ProviderConfig, type ProviderName } from "./create.js";
export { RagEngine, type RagEngineOptions } from "./engine.js";
export { HttpBackend, normalizeResult, type HttpBackendOptions } from "./backend.js";
export { Ingestor, chunkDocuments, type IngestOptions, type IngestReport, type SourceDocument } from "./ingest.js";
export { chunkText, type ChunkOptions } from "./chunk.js";

export { KeywordRetriever, matchesFilter } from "./retrieval/keyword.js";
export { VectorRetriever } from "./retrieval/vector.js";
export { HybridRetriever, type HybridOptions } from "./retrieval/hybrid.js";

export * from "./providers/index.js";
export * from "./stores/index.js";
export * from "./guardrails/index.js";

export {
  buildContextBlock,
  buildSystemPrompt,
  buildUserMessage,
  trimHistory,
  type SystemPromptOptions,
} from "./prompt.js";

export { RagError } from "./util/errors.js";
export { assertKeyNotInBrowser, isBrowser } from "./util/environment.js";
export { cosineSimilarity, l2normalize } from "./util/vector.js";

export type {
  AskRequest,
  AskResult,
  ChatMessage,
  ChatRole,
  Chunk,
  EmbedTaskType,
  EmbeddingProvider,
  GenerateRequest,
  Guardrail,
  GuardrailCategory,
  GuardrailContext,
  GuardrailEvent,
  GuardrailStage,
  GuardrailVerdict,
  LLMProvider,
  RagClient,
  RetrievedChunk,
  Retriever,
  SearchOptions,
  StreamEvent,
  VectorRecord,
  VectorStore,
} from "./types.js";

export const VERSION = "0.1.0";
