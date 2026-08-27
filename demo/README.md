# GuardRAG live demo

A single static page that runs the published `@guardrag/core` **entirely in the
visitor's browser, with no API key**.

- **Real:** retrieval (TF-IDF), all guardrails, citation numbering, the source
  panel, and the grounding gate that refuses off-topic questions.
- **Faked:** generation. `extractiveLLM` in `demo.js` quotes the most relevant
  sentence from the retrieved passage instead of calling a model.

That split is what makes the demo safe to host publicly: there is no credential
to leak and no quota to burn, so it cannot be abused. It is also honest — the
answer is visibly a quote, not model prose.

## Run it locally

```bash
npm run demo          # vendors the bundle, serves at http://localhost:4173
```

Any static server works; the page needs `http://`, not `file://`, because it
uses ES modules.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and styles. No build step, no framework. |
| `demo.js` | Wires up `RagEngine`, the extractive stub, and the pipeline trace. |
| `knowledge-base.js` | The six fictional documents, and the probe buttons. |
| `vendor/guardrag-core.js` | Generated. The built ESM bundle — see `vendor/README.md`. |

## Deployment

`.github/workflows/pages.yml` publishes this directory to GitHub Pages on every
push to `main` that touches `demo/` or `packages/core/`. The workflow re-vendors
the bundle so the hosted demo always matches `main`, and it fails the deploy if
any credential-shaped string is ever found in this directory.
