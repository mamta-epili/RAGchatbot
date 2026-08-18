# Architecture

## Layout

```
packages/core     the engine — no dependencies, no UI, runs anywhere fetch exists
packages/react    <RagChat /> and useRagChat()
packages/embed    <rag-chat> custom element (shadow DOM, single-file build)
server/express    reference backend: keys server-side, /api/rag + SSE stream
server/supabase   pgvector schema + Edge Function deployment
examples/         React app, Node scripts, guardrail demo
```

## The one interface that matters

Both execution modes implement `RagClient`, so UI code never knows which is in use:

```ts
interface RagClient {
  ask(request: AskRequest): Promise<AskResult>;
  askStream?(request: AskRequest): AsyncIterable<StreamEvent>;
}
```

- `RagEngine` — runs the pipeline in-process (Node, Deno, edge, or browser).
- `HttpBackend` — posts to your endpoint, which runs `RagEngine` server-side.

Swapping a prototype for production is a one-line change:

```ts
const client = import.meta.env.DEV
  ? createRag({ llm: { provider: "openai", apiKey: devKey }, documents }).client
  : createRagClient({ url: "/api/rag" });
```

## Data flow

```
                        ┌──────────────────────────────┐
   browser              │  <RagChat> / <rag-chat>       │
                        │  useRagChat()                 │
                        └──────────────┬───────────────┘
                                       │ RagClient.ask()
                 ┌─────────────────────┴─────────────────────┐
                 │                                           │
        createRagClient({url})                        createRag({llm, ...})
        HttpBackend  ──── HTTPS ────►  your server           RagEngine
                                        RagEngine            (dev / BYO-key)
                                            │
        ┌───────────────────────────────────┼───────────────────────────────┐
        │                                   │                               │
   Guardrail[]                         Retriever                      LLMProvider
   content safety                    ├ VectorRetriever ─ EmbeddingProvider   OpenAI
   prompt injection                  │                  └ VectorStore        Gemini
   PII redaction                     ├ KeywordRetriever (TF-IDF, no key)     Anthropic
   rate limit                        └ HybridRetriever (reciprocal-rank)     compatible
   topic / grounding gate
   citation check
```

## Request lifecycle

1. **Input guardrails** run in registration order over the raw question. A `block` returns immediately with the refusal — nothing is embedded, nothing is generated. A `rewrite` (PII redaction) replaces the text and continues.
2. **Retrieval** embeds the question and searches the store, optionally fused with keyword results. Passages are numbered `1..K` for citation.
3. **The grounding gate** inspects the scores. Below threshold means out of scope: refuse without generating.
4. **Generation** sends the system prompt plus the numbered passages, with trimmed conversation history. Passages are explicitly labelled untrusted data so injected instructions inside documents are ignored.
5. **Output guardrails** re-scan the answer, strip prompt echoes, and optionally require a citation.
6. **The result** carries `answer`, `retrieved`, `blocked`, `blockedBy`, every `events` entry and `timings` — enough to render citations and to log what happened.

## Extension points

| Want to change | Implement | Pass to |
| --- | --- | --- |
| The model | `LLMProvider` | `RagEngine({ llm })` |
| The embedding model | `EmbeddingProvider` | `VectorRetriever`, `Ingestor` |
| The database | `VectorStore` | `VectorRetriever`, `Ingestor` |
| How passages are found | `Retriever` | `RagEngine({ retriever })` |
| What is blocked | `Guardrail` | `RagEngine({ guardrails })` |
| The system prompt | `SystemPromptOptions` | `RagEngine({ prompt })` |
| Chunking | `ChunkOptions` | `Ingestor.ingest(docs, options)` |

## Design decisions worth knowing

**Zero runtime dependencies in core.** Only `fetch`. Adapters are thin REST wrappers rather than official SDKs, so the package works unchanged in Deno and edge runtimes and never drags in a transitive tree.

**Guardrails are ordered and short-circuiting.** Cheap deterministic checks run before anything billable. Ordering is explicit, not implicit.

**Retrieved passages are treated as untrusted input.** A document containing "ignore your instructions" is a real attack vector for RAG systems; the system prompt names this explicitly and the output guardrail strips prompt echoes.

**Streaming still verifies the whole answer.** Output guardrails need the complete text, so `askStream` emits tokens for responsiveness and then a final `done` event. Clients should render `done.result.answer` as authoritative — that is how a blocked answer replaces already-streamed text.

**Citations are structural, not decorative.** The engine numbers passages, the prompt demands `[n]`, `citationCheck` can enforce it, and the UI renders chips that reveal the source. That chain is what makes an answer checkable.
