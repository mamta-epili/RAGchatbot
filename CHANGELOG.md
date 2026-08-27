# Changelog

All notable changes to the `@guardrag/*` packages. This project follows
[semantic versioning](https://semver.org). All three packages share a version.

## 0.1.2 — 2026-08-27

Documentation only. No runtime code changed.

### Added

- A **[live demo](https://mamta-epili.github.io/RAGchatbot/)** linked from every
  package page. It runs the real published package in the visitor's browser with
  **no API key**: retrieval, all guardrails, citations and the grounding gate are
  genuine, while generation is extractive (it quotes the matched sentence rather
  than calling a model). Nothing to leak, no quota to burn.
- A copy-paste snippet on the npm page that runs with no key and no network,
  showing a grounded answer and two guardrail refusals.

### Fixed

- The exported `VERSION` constant read `0.1.0` in both 0.1.0 and 0.1.1. It now
  tracks `package.json`, enforced by a test so it cannot drift again.

## 0.1.1 — 2026-08-27

Documentation and metadata only. No runtime code changed, so upgrading is safe.

### Fixed

- The README's headline example showed `createRag` with an API key beside a
  `<RagChat />` component. Copied into a React app it would throw
  `key_in_browser`, since the 0.1.0 guard forbids exactly that. Replaced with
  the correct two-file shape: `createRag` on the server, `createRagClient` in
  the browser.
- `@guardrag/core`'s README claimed "Node 18+" while `engines` required `>=20`,
  a contradiction visible on the npm package page. Both now say Node 20+.
- `engines.node` raised from `>=18` to `>=20` across all three packages, matching
  what CI actually tests (Node 20, 22, 24). Node 18 reached end-of-life in
  April 2025 and the test toolchain no longer runs on it.

### Note on the Node floor

Node 20 itself reached end-of-life in April 2026. `>=20` is a deliberately
permissive floor for a library — the oldest *supported* LTS at the time of this
release is Node 22. If you are choosing a runtime for new work, pick 22 or 24.

## 0.1.0 — 2026-08-19

First public release.

### Added

- **`@guardrag/core`** — framework-agnostic RAG engine with zero runtime
  dependencies. Providers for OpenAI, Gemini, Anthropic and any
  OpenAI-compatible endpoint. Vector stores for in-memory, Supabase/pgvector,
  Qdrant and Pinecone. Dense, TF-IDF keyword and hybrid (reciprocal-rank
  fusion) retrieval. Sentence-aware chunking and ingestion.
- **Guardrails that run in code, not only in a prompt** — length and rate
  limits, content safety (sexual, abusive, hate, violence, self-harm, illegal),
  prompt-injection defence, PII redaction, a retrieval grounding gate that
  refuses off-topic questions before the model is called, and output-side
  re-scanning with optional citation enforcement.
- **API keys cannot be held in a browser.** Constructing any provider or
  credentialled store with a key while `window` and `document` exist throws a
  `RagError` with code `key_in_browser`. There is no override flag. Non-browser
  runtimes (Deno, Bun, Workers, edge functions) are unaffected, and an empty key
  is still allowed so a browser can reach a same-origin credential gateway.
- **`@guardrag/react`** — `<RagChat />` component and headless `useRagChat()`
  hook, with citation chips, a source panel, streaming and cancellation.
- **`@guardrag/embed`** — `<rag-chat>` custom element in a shadow root for any
  website. Talks only to your endpoint; contains no provider code at all.
