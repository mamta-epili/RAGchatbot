/**
 * One-off ingestion: reads `documents.json` and writes chunks + embeddings into
 * the configured vector store. Run it whenever the knowledge base changes.
 *
 *   npm run ingest
 */
import "./env.js"; // must come first: populates process.env from .env
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildEmbeddings, buildStore } from "./rag.js";
import { Ingestor } from "@guardrag/core";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.join(here, "..", "documents.json");

const documents = JSON.parse(await readFile(file, "utf8"));
const embeddings = buildEmbeddings();
const store = buildStore();

if (store.ensureCollection) await store.ensureCollection(embeddings.dimensions);

const report = await new Ingestor(embeddings, store).ingest(documents, {
  onProgress: ({ document, chunks, done, total }) =>
    console.log(`[${done}/${total}] ${document}: ${chunks} chunks`),
});

console.log(`\nDone. ${report.chunks} chunks from ${report.documents} documents.`);
if (store.name === "memory") {
  console.warn("Note: VECTOR_STORE=memory is not persistent — set a real store before ingesting for production.");
}
