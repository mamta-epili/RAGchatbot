# @guardrag/core

The engine behind [GuardRAG](https://github.com/mamta-epili/RAGchatbot): a framework-agnostic RAG pipeline with bring-your-own keys, pluggable vector stores and guardrails that run in code rather than only in a prompt.

Zero runtime dependencies — just `fetch`. Works in Node 20+, Deno, Bun, edge runtimes and browsers.

```bash
npm install @guardrag/core
```

Run it on a server — the SDK throws if a key is used inside a browser.

```ts
import { createRag } from "@guardrag/core";

const { client, ready } = createRag({
  llm: { provider: "openai", apiKey: process.env.LLM_API_KEY },
  documents: [{ title: "Warranty", text: "The frame carries a 5-year warranty." }],
  prompt: { topic: "the Helios e-bike documentation" },
});
await ready;

const { answer, retrieved, blocked } = await client.ask({ question: "How long is the frame warranty?" });
```

## What you get

- **Providers:** OpenAI, Gemini, Anthropic, and any OpenAI-compatible endpoint (Ollama, Groq, OpenRouter, vLLM, LM Studio).
- **Vector stores:** in-memory, Supabase/pgvector, Qdrant, Pinecone — or your own via the `VectorStore` interface.
- **Retrieval:** dense, TF-IDF keyword (no API key needed), or hybrid with reciprocal-rank fusion.
- **Guardrails:** content safety, prompt-injection defence, PII redaction, rate limiting, and a grounding gate that refuses off-topic questions before the model is called.
- **Citations:** passages are numbered and the answer must reference them as `[n]`.
- **Keys can't leak client-side:** constructing a provider or store with an API key inside a browser throws, with no override flag.

## In the browser

Browsers get a client that holds no secret, and talk to the server above:

```ts
import { createRagClient } from "@guardrag/core";
const client = createRagClient({ url: "/api/rag" });
```

## Documentation

Full docs, a reference backend and examples are in the [repository](https://github.com/mamta-epili/RAGchatbot): [quickstart](https://github.com/mamta-epili/RAGchatbot/blob/main/docs/quickstart.md) · [guardrails](https://github.com/mamta-epili/RAGchatbot/blob/main/docs/guardrails.md) · [providers](https://github.com/mamta-epili/RAGchatbot/blob/main/docs/providers.md).

MIT licensed.
