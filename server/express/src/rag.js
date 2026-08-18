/**
 * Builds the engine from environment variables. Shared by the HTTP server and
 * the ingest script so both use identical provider/store configuration.
 */
import {
  AnthropicLLM,
  GeminiEmbeddings,
  GeminiLLM,
  HybridRetriever,
  Ingestor,
  KeywordRetriever,
  MemoryVectorStore,
  OpenAIEmbeddings,
  OpenAILLM,
  PineconeStore,
  QdrantStore,
  RagEngine,
  SupabaseVectorStore,
  VectorRetriever,
  chunkDocuments,
} from "@guardrag/core";

const env = (key, fallback = undefined) => process.env[key] || fallback;

/**
 * Offline stub used by `LLM_PROVIDER=stub`. It composes an answer out of the
 * retrieved passages instead of calling a model, so you can exercise the whole
 * stack — retrieval, guardrails, citations, the UI — with no API key and no
 * spend. Never use it in production: it does not understand the question.
 */
function buildStubLLM() {
  return {
    name: "stub",
    model: "stub-offline",
    async generate({ messages }) {
      const last = messages.at(-1)?.content ?? "";
      // Passage lines look like: `[1] (Source title) Body text...`
      const passages = [...last.matchAll(/^\[(\d+)\](?:\s*\([^)]*\))?\s*(.+)$/gm)].slice(0, 2);
      if (!passages.length) return "I don't have that information in the knowledge base.";
      const sentences = passages.map(([, n, text]) => `${text.split(/(?<=[.!?])\s/)[0]} [${n}]`);
      return `(stub answer, no model was called) ${sentences.join(" ")}`;
    },
  };
}

export function buildLLM() {
  const provider = env("LLM_PROVIDER", "openai");
  if (provider === "stub") return buildStubLLM();

  const apiKey = env("LLM_API_KEY");
  if (!apiKey) throw new Error("LLM_API_KEY is not set.");
  const model = env("LLM_MODEL");
  const baseUrl = env("LLM_BASE_URL");

  if (provider === "gemini") return new GeminiLLM({ apiKey, model, baseUrl });
  if (provider === "anthropic") return new AnthropicLLM({ apiKey, model, baseUrl });
  return new OpenAILLM({ apiKey, model, baseUrl });
}

export function buildEmbeddings() {
  const provider = env("EMBEDDING_PROVIDER", env("LLM_PROVIDER", "openai"));
  const apiKey = env("EMBEDDING_API_KEY", env("LLM_API_KEY"));
  const model = env("EMBEDDING_MODEL");
  if (provider === "anthropic") {
    throw new Error(
      "Anthropic has no embedding API. Set EMBEDDING_PROVIDER=openai (or gemini) with its own key.",
    );
  }
  if (provider === "gemini") return new GeminiEmbeddings({ apiKey, model });
  return new OpenAIEmbeddings({ apiKey, model, baseUrl: env("LLM_BASE_URL") });
}

export function buildStore() {
  switch (env("VECTOR_STORE", "memory")) {
    case "supabase":
      return new SupabaseVectorStore({
        url: env("SUPABASE_URL"),
        apiKey: env("SUPABASE_SERVICE_ROLE_KEY"),
      });
    case "qdrant":
      return new QdrantStore({
        url: env("QDRANT_URL"),
        apiKey: env("QDRANT_API_KEY"),
        collection: env("QDRANT_COLLECTION", "guardrag"),
      });
    case "pinecone":
      return new PineconeStore({
        indexHost: env("PINECONE_INDEX_HOST"),
        apiKey: env("PINECONE_API_KEY"),
      });
    default:
      return new MemoryVectorStore();
  }
}

/**
 * `documents` is only needed for the in-memory store (which starts empty on
 * every boot) and for the lexical half of hybrid retrieval.
 */
export function buildEngine({ documents = [] } = {}) {
  // RETRIEVAL=keyword skips embeddings entirely (TF-IDF only). Combined with
  // LLM_PROVIDER=stub this gives a fully offline, keyless smoke test.
  const keywordOnly = env("RETRIEVAL") === "keyword";
  const embeddings = keywordOnly ? null : buildEmbeddings();
  const store = keywordOnly ? null : buildStore();

  const retriever = keywordOnly
    ? new KeywordRetriever(chunkDocuments(documents))
    : new HybridRetriever([
        new VectorRetriever(embeddings, store),
        new KeywordRetriever(chunkDocuments(documents)),
      ]);

  const engine = new RagEngine({
    retriever,
    llm: buildLLM(),
    prompt: { topic: env("RAG_TOPIC", "the documents in this knowledge base") },
    guardrailOptions: {
      rate: { max: 30, windowMs: 60_000 },
      topic: { minTopScore: keywordOnly ? 0.08 : 0.28 },
      citations: { requireCitation: false },
      pii: { redactOutput: false },
    },
    topK: 5,
    minScore: keywordOnly ? 0.05 : 0.2,
    onGuardrailEvent: (event) => {
      // Log blocks so you can see what your users are trying to do.
      if (event.action === "block") {
        console.warn(`[guardrail] ${event.stage}/${event.guardrail} -> ${event.category} (${event.detail ?? ""})`);
      }
    },
  });

  return {
    engine,
    embeddings,
    store,
    ingestor: embeddings && store ? new Ingestor(embeddings, store) : null,
  };
}
