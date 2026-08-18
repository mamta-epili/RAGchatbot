# Providers & vector stores

Everything is an interface, so "bring your own" is the default rather than a feature.

Every adapter on this page holds a credential, so all of them must be constructed
**server-side** — in Node, Deno, Bun, a Worker or an edge function. Doing it in a
browser throws a `RagError` with code `key_in_browser`. Browsers use
`createRagClient({ url })` to reach a server that owns these objects.

## LLM providers

| Provider | Class | Default model | Streaming |
| --- | --- | --- | --- |
| OpenAI | `OpenAILLM` | `gpt-4o-mini` | yes |
| Google Gemini | `GeminiLLM` | `gemini-2.5-flash` | yes |
| Anthropic | `AnthropicLLM` | `claude-sonnet-5` | yes |
| Anything OpenAI-compatible | `openAICompatible` | — | yes |

```ts
import { createRag } from "@guardrag/core";

createRag({ llm: { provider: "gemini", apiKey, model: "gemini-2.5-flash" } });
createRag({ llm: { provider: "anthropic", apiKey } , embeddings: { provider: "openai", apiKey: openaiKey } });
```

Anthropic has no embedding API, so pair it with OpenAI/Gemini embeddings — or pass `embeddings: false` to use keyword-only retrieval.

### Local and alternative endpoints

Any server speaking the OpenAI chat-completions format works by setting `baseUrl`:

```ts
// Ollama
createRag({ llm: { provider: "openai-compatible", baseUrl: "http://localhost:11434/v1", model: "llama3.1", apiKey: "ollama" } });

// Groq
createRag({ llm: { provider: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", apiKey } });

// OpenRouter, Together, vLLM, LM Studio, Azure OpenAI proxies — same shape.
```

### Writing your own

```ts
import type { LLMProvider } from "@guardrag/core";

const myLLM: LLMProvider = {
  name: "my-llm",
  model: "internal-v2",
  async generate({ system, messages, temperature, maxTokens, signal }) {
    const res = await fetch("https://internal/generate", {
      method: "POST",
      body: JSON.stringify({ system, messages, temperature, maxTokens }),
      signal,
    });
    return (await res.json()).text;
  },
  // Optional: implement `stream` for token-by-token output.
};
```

## Embedding providers

| Provider | Class | Default model | Dimensions |
| --- | --- | --- | --- |
| OpenAI | `OpenAIEmbeddings` | `text-embedding-3-small` | 1536 (configurable) |
| Google | `GeminiEmbeddings` | `gemini-embedding-001` | 1536 (configurable) |

Two rules matter:

1. **Dimensions must match your vector store column.** Changing embedding model means re-creating the index and re-ingesting everything.
2. **Vectors must be unit length for cosine search.** OpenAI returns normalised vectors; Gemini does not below 3072 dims, so the SDK normalises them for you.

## Vector stores

| Store | Class | Best for |
| --- | --- | --- |
| In-memory | `MemoryVectorStore` | Tests, demos, up to a few thousand chunks. Serialise with `toJSON()` to ship a prebuilt index. |
| Supabase / Postgres | `SupabaseVectorStore` | The default production choice. Schema in [`server/supabase/migrations`](../server/supabase/migrations). |
| Qdrant | `QdrantStore` | Self-hosted or cloud; call `ensureCollection(dims)` once. |
| Pinecone | `PineconeStore` | Serverless, no ops. |

```ts
import { SupabaseVectorStore, VectorRetriever, RagEngine } from "@guardrag/core";

const store = new SupabaseVectorStore({
  url: process.env.SUPABASE_URL,
  apiKey: process.env.SUPABASE_SERVICE_ROLE_KEY, // service role: server-side only
});
```

Custom store — implement two methods:

```ts
import type { VectorStore } from "@guardrag/core";

const store: VectorStore = {
  name: "my-store",
  async upsert(records) { /* records: { id, embedding, text, source, metadata } */ },
  async search(embedding, { topK, minScore, filter }) {
    return []; // RetrievedChunk[]: { n, text, score, source?, metadata? }
  },
};
```

## Retrieval strategies

```ts
import { VectorRetriever, KeywordRetriever, HybridRetriever, chunkDocuments } from "@guardrag/core";

const vector = new VectorRetriever(embeddings, store);
const keyword = new KeywordRetriever(chunkDocuments(documents)); // TF-IDF, no API key
const hybrid = new HybridRetriever([vector, keyword], { weights: [1, 0.7] });
```

`createRag` uses hybrid by default (`hybrid: false` to disable). Hybrid retrieval reliably beats dense-only search on product names, part numbers and other rare tokens that embeddings blur together.

`KeywordRetriever` alone requires no embedding API at all — useful for offline builds, tests, and small documentation sites.

## Ingestion

```ts
import { Ingestor } from "@guardrag/core";

const report = await new Ingestor(embeddings, store).ingest(documents, {
  targetTokens: 650,     // ~500 words per chunk
  overlapRatio: 0.15,    // 15% overlap so answers don't fall between chunks
  batchSize: 32,
  onProgress: (p) => console.log(`${p.done}/${p.total} ${p.document}`),
});
```

Chunk ids are `${documentId}::${index}`, so re-ingesting the same document overwrites its chunks instead of duplicating them.

Rules of thumb: 400–800 tokens per chunk, 10–20% overlap. Smaller chunks retrieve more precisely but lose context; larger chunks dilute the similarity score of the sentence that actually matters.
