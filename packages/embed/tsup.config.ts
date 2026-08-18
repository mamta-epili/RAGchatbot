import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: ["src/index.ts"],
    format: ["esm"],
    dts: true,
    sourcemap: true,
    clean: true,
    target: "es2022",
    external: ["@guardrag/core"],
  },
  {
    // Single-file build for <script src="..."> usage: core is bundled in.
    entry: { guardrag: "src/index.ts" },
    format: ["iife"],
    globalName: "GuardRag",
    minify: true,
    sourcemap: true,
    target: "es2020",
    outExtension: () => ({ js: ".global.js" }),
  },
]);
