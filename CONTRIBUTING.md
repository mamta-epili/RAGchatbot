# Contributing

Thanks for helping out. This project is MIT-licensed and welcomes contributions of any size.

## Getting set up

```bash
git clone <your fork>
cd RAGchatbot
npm install
npm test          # no API keys required — providers are stubbed
npm run typecheck
npm run build
```

## Ground rules

- **Tests must not need network access or API keys.** Use the fakes in `packages/core/test/fakes.ts`.
- **Core stays dependency-free.** New adapters use `fetch` via `src/util/http.ts`, not a vendor SDK.
- **Types over `any`.** `strict` is on and `noUncheckedIndexedAccess` is deliberate.
- **Comment the *why*.** Threshold values, normalisation steps and safety trade-offs need a sentence explaining them; obvious code does not need narration.

## Especially useful contributions

**Guardrail rules.** If you find a phrasing that slips past `contentSafety` or `promptInjection`, open a PR that adds the pattern *and* a test case in `packages/core/test/guardrails.test.ts`. Include a benign phrase that must still pass, so we don't trade a false negative for a false positive.

**Language coverage.** The rule sets are English-heavy with some Hindi/Hinglish. Additions for other languages are very welcome — please note in the PR which words are slurs versus reclaimed or context-dependent terms.

**New adapters.** A provider or vector store adapter should be a single file under `src/providers/` or `src/stores/`, export its options interface, and be exported from that folder's `index.ts`.

## Pull requests

1. Branch from `main`.
2. `npm run release` must pass (clean → typecheck → test → build).
3. Describe user-visible changes and any threshold or default you changed.
4. One logical change per PR.

## Reporting bugs

Include the SDK version, provider, vector store, and a minimal reproduction. For guardrail bugs, the exact input text is the most useful thing you can give us — if it is something you would rather not paste publicly, see [SECURITY.md](SECURITY.md).
