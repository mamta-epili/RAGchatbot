# Vendored dependency

`guardrag-core.js` is the built ESM bundle of `@guardrag/core`, copied here so the
demo has **no third-party CDN dependency** — if esm.sh or jsDelivr were down, or
changed behaviour, the demo would still work and would still be the exact code
this repository builds.

It is a generated file. Refresh it with:

```bash
npm run demo:vendor
```

The GitHub Pages workflow runs that step on every deploy, so the hosted demo
always matches `main`.
