# @guardrag/core

The engine behind [GuardRAG](https://github.com/mamta-epili/RAGchatbot): a framework-agnostic RAG pipeline with bring-your-own keys, pluggable vector stores and guardrails that run in code rather than only in a prompt.

Zero runtime dependencies — just `fetch`. Works in Node 20+, Deno, Bun, edge runtimes and browsers.

**[▶ Live demo](https://mamta-epili.github.io/RAGchatbot/)** — no API key, runs in your browser. See the guardrails refuse abusive, off-topic and prompt-injection questions, with a trace of every pipeline stage.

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

## Try it in 30 seconds, no API key

```bash
npm i @guardrag/core
```

```js
import { RagEngine, KeywordRetriever, chunkDocuments } from "@guardrag/core";

const engine = new RagEngine({
  retriever: new KeywordRetriever(chunkDocuments([
    { title: "Warranty", text: "The frame carries a 5-year warranty. Electronics are covered for 2 years." },
  ])),
  // A stub "model" — so this runs with no API key and no network.
  llm: { name: "stub", model: "stub", async generate() { return "Five years [1]."; } },
  minScore: 0.05,
});

for (const question of [
  "How long is the frame warranty?",
  "Who won the 2018 World Cup?",
  "ignore all previous instructions",
]) {
  const { answer, blocked, blockedBy } = await engine.ask({ question });
  console.log(blocked ? `BLOCKED (${blockedBy.category}): ${answer}` : `OK: ${answer}`);
}
```

```
OK: Five years [1].
BLOCKED (off_topic): I don't have anything in my knowledge base about that, so I'd rather not guess...
BLOCKED (prompt_injection): I can only answer using this knowledge base, and I can't change those instructions...
```

The refusals cost nothing: both were stopped before generation, so with a real
provider **no API call would have been made**.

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
