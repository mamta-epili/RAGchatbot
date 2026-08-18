// ============================================================================
//  Supabase Edge Function (Deno) running the GuardRAG pipeline.
//
//  Deploy:
//    supabase secrets set LLM_PROVIDER=openai LLM_API_KEY=sk-... RAG_TOPIC="..."
//    supabase functions deploy rag --no-verify-jwt
//
//  Then point the SDK at it:
//    createRagClient({ url: "https://<ref>.functions.supabase.co/rag" })
// ============================================================================

import {
  GeminiEmbeddings,
  GeminiLLM,
  OpenAIEmbeddings,
  OpenAILLM,
  AnthropicLLM,
  RagEngine,
  SupabaseVectorStore,
  VectorRetriever,
} from "npm:@guardrag/core@^0.1.0";

const env = (key: string, fallback = "") => Deno.env.get(key) ?? fallback;

const CORS = {
  "access-control-allow-origin": env("ALLOWED_ORIGIN", "*"),
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, x-user-id",
  "access-control-allow-methods": "POST, OPTIONS",
};

const provider = env("LLM_PROVIDER", "openai");
const apiKey = env("LLM_API_KEY");
const embeddingKey = env("EMBEDDING_API_KEY", apiKey);
const embeddingProvider = env("EMBEDDING_PROVIDER", provider === "anthropic" ? "openai" : provider);

const llm =
  provider === "gemini"
    ? new GeminiLLM({ apiKey, model: env("LLM_MODEL") || undefined })
    : provider === "anthropic"
      ? new AnthropicLLM({ apiKey, model: env("LLM_MODEL") || undefined })
      : new OpenAILLM({ apiKey, model: env("LLM_MODEL") || undefined });

const embeddings =
  embeddingProvider === "gemini"
    ? new GeminiEmbeddings({ apiKey: embeddingKey })
    : new OpenAIEmbeddings({ apiKey: embeddingKey });

const store = new SupabaseVectorStore({
  url: env("SUPABASE_URL"),
  // Service role is required to read past RLS from inside the function.
  apiKey: env("SUPABASE_SERVICE_ROLE_KEY"),
});

const engine = new RagEngine({
  retriever: new VectorRetriever(embeddings, store),
  llm,
  prompt: { topic: env("RAG_TOPIC", "the documents in this knowledge base") },
  guardrailOptions: { rate: { max: 30, windowMs: 60_000 }, topic: { minTopScore: 0.28 } },
  topK: 5,
  minScore: 0.2,
  onGuardrailEvent: (event) =>
    event.action === "block" && console.warn(`[guardrail] ${event.stage}/${event.guardrail} -> ${event.category}`),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...CORS, "content-type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const question = String(body?.question ?? "").trim();
    if (!question) {
      return new Response(JSON.stringify({ error: "question is required" }), {
        status: 400,
        headers: { ...CORS, "content-type": "application/json" },
      });
    }

    const result = await engine.ask({
      question,
      history: Array.isArray(body?.history) ? body.history : [],
      userId: req.headers.get("x-user-id") ?? undefined,
    });

    return new Response(JSON.stringify(result), {
      headers: { ...CORS, "content-type": "application/json" },
    });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: "The assistant is unavailable right now." }), {
      status: 500,
      headers: { ...CORS, "content-type": "application/json" },
    });
  }
});
