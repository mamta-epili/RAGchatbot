/**
 * Core contracts for GuardRAG. Everything in the SDK is expressed in terms of
 * these interfaces, so any LLM, embedding model or vector store can be plugged
 * in without touching engine code.
 */

/** A piece of source text, before it has been embedded. */
export interface Chunk {
  id?: string;
  text: string;
  /** Human-readable origin, shown to users as a citation label. */
  source?: string;
  metadata?: Record<string, unknown>;
}

/** A chunk returned by retrieval, numbered for citation as `[n]`. */
export interface RetrievedChunk extends Chunk {
  /** 1-based citation number handed to the model. */
  n: number;
  /** Relevance score, normalised to 0..1 (higher is more relevant). */
  score: number;
}

/** A stored record: chunk text plus its vector. */
export interface VectorRecord {
  id: string;
  embedding: number[];
  text: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface SearchOptions {
  topK: number;
  /** Drop results scoring below this (0..1). */
  minScore?: number;
  /** Exact-match metadata filter, e.g. `{ tenant: "acme" }`. */
  filter?: Record<string, unknown>;
  signal?: AbortSignal;
}

/** Pluggable vector database. */
export interface VectorStore {
  readonly name: string;
  upsert(records: VectorRecord[]): Promise<void>;
  search(embedding: number[], options: SearchOptions): Promise<RetrievedChunk[]>;
  /** Remove records by id. Optional — not every backend supports it. */
  remove?(ids: string[]): Promise<void>;
  /** Wipe the index. Optional. */
  clear?(): Promise<void>;
}

export type EmbedTaskType = "document" | "query";

/** Pluggable embedding model. */
export interface EmbeddingProvider {
  readonly name: string;
  /** Vector width produced by this model — must match the vector store column. */
  readonly dimensions: number;
  embed(
    texts: string[],
    options?: { taskType?: EmbedTaskType; signal?: AbortSignal },
  ): Promise<number[][]>;
}

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface GenerateRequest {
  /** System instruction. Kept separate because most APIs treat it specially. */
  system?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Pluggable chat/completion model. */
export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate(request: GenerateRequest): Promise<string>;
  /** Optional token streaming. The engine falls back to `generate` without it. */
  stream?(request: GenerateRequest): AsyncIterable<string>;
}

/** Anything that can turn a question into candidate passages. */
export interface Retriever {
  readonly name: string;
  retrieve(
    query: string,
    options?: { topK?: number; minScore?: number; filter?: Record<string, unknown>; signal?: AbortSignal },
  ): Promise<RetrievedChunk[]>;
}

// ---------------------------------------------------------------- guardrails

export type GuardrailStage = "input" | "retrieval" | "output";

export type GuardrailCategory =
  | "sexual"
  | "abusive"
  | "hate"
  | "violence"
  | "self_harm"
  | "illegal"
  | "prompt_injection"
  | "off_topic"
  | "too_long"
  | "rate_limited"
  | "ungrounded"
  | "custom";

export type GuardrailVerdict =
  | { action: "allow" }
  /** Stop the pipeline and return `message` to the user. */
  | { action: "block"; category: GuardrailCategory; message: string; detail?: string }
  /** Continue, but with substituted text (e.g. PII redaction). */
  | { action: "rewrite"; text: string; category?: GuardrailCategory; detail?: string };

export interface GuardrailContext {
  /** Stable id used for per-user rate limiting; supplied by the host app. */
  userId?: string;
  history: ChatMessage[];
  retrieved?: RetrievedChunk[];
  /** Free-form description of what the bot is allowed to talk about. */
  topic?: string;
}

/** A single guardrail. Implement only the stages you care about. */
export interface Guardrail {
  readonly name: string;
  checkInput?(text: string, ctx: GuardrailContext): GuardrailVerdict | Promise<GuardrailVerdict>;
  checkRetrieval?(
    retrieved: RetrievedChunk[],
    ctx: GuardrailContext,
  ): GuardrailVerdict | Promise<GuardrailVerdict>;
  checkOutput?(text: string, ctx: GuardrailContext): GuardrailVerdict | Promise<GuardrailVerdict>;
}

export interface GuardrailEvent {
  stage: GuardrailStage;
  guardrail: string;
  action: "block" | "rewrite";
  category?: GuardrailCategory;
  detail?: string;
}

// ---------------------------------------------------------------- ask/answer

export interface AskRequest {
  question: string;
  /** Prior turns, oldest first. The engine trims these to `historyLimit`. */
  history?: ChatMessage[];
  userId?: string;
  topK?: number;
  filter?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface AskResult {
  answer: string;
  /** True when a guardrail stopped the pipeline; `answer` is then the refusal. */
  blocked: boolean;
  blockedBy?: GuardrailEvent;
  /** Every guardrail action taken, including non-blocking rewrites. */
  events: GuardrailEvent[];
  retrieved: RetrievedChunk[];
  /** Wall-clock timings in ms, useful for debugging and demos. */
  timings?: { retrieval: number; generation: number; total: number };
}

export type StreamEvent =
  | { type: "retrieval"; retrieved: RetrievedChunk[] }
  | { type: "token"; token: string }
  | { type: "guardrail"; event: GuardrailEvent }
  | { type: "done"; result: AskResult }
  | { type: "error"; error: string };

/**
 * The single surface the UI talks to. Both the local engine and the HTTP
 * backend client implement it, so a `<RagChat>` works either way.
 */
export interface RagClient {
  ask(request: AskRequest): Promise<AskResult>;
  askStream?(request: AskRequest): AsyncIterable<StreamEvent>;
}
