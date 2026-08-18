/**
 * Reference backend for @guardrag/core.
 *
 *   POST /api/rag          -> AskResult
 *   POST /api/rag/stream   -> text/event-stream of StreamEvent
 *   GET  /api/health
 *
 * Keys live here, never in the browser. Point the SDK at it with:
 *   createRagClient({ url: "http://localhost:8787/api/rag" })
 */
import "./env.js"; // must come first: populates process.env from .env
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import cors from "cors";
import express from "express";
import { buildEngine } from "./rag.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

async function loadSeedDocuments() {
  try {
    const raw = await readFile(path.join(here, "..", "documents.json"), "utf8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

const documents = await loadSeedDocuments();
const { engine, ingestor, store } = buildEngine({ documents });

// The in-memory store is empty on boot, so index the seed docs once.
// With RETRIEVAL=keyword there is no store or ingestor at all.
if (ingestor && store?.name === "memory" && documents.length) {
  const report = await ingestor.ingest(documents);
  console.log(`Indexed ${report.chunks} chunks from ${report.documents} documents.`);
} else if (!ingestor) {
  console.log(`Keyword-only retrieval over ${documents.length} documents (no embeddings).`);
}

const app = express();
app.use(express.json({ limit: "256kb" }));
app.use(
  cors({
    origin: (process.env.ALLOWED_ORIGINS || "*").split(",").map((s) => s.trim()),
  }),
);

/** Identify the caller for per-user rate limiting. Replace with your auth. */
const identify = (req) =>
  req.get("x-user-id") || req.ip || "anonymous";

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/rag", async (req, res) => {
  const question = String(req.body?.question ?? "");
  if (!question.trim()) return res.status(400).json({ error: "question is required" });

  try {
    const result = await engine.ask({
      question,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      userId: identify(req),
    });
    res.json(result);
  } catch (error) {
    console.error("ask failed:", error);
    res.status(500).json({ error: "The assistant is unavailable right now." });
  }
});

app.post("/api/rag/stream", async (req, res) => {
  const question = String(req.body?.question ?? "");
  if (!question.trim()) return res.status(400).json({ error: "question is required" });

  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });

  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  const abort = new AbortController();
  req.on("close", () => abort.abort());

  try {
    for await (const event of engine.askStream({
      question,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      userId: identify(req),
      signal: abort.signal,
    })) {
      send(event);
    }
  } catch (error) {
    console.error("stream failed:", error);
    send({ type: "error", error: "The assistant is unavailable right now." });
  } finally {
    res.write("data: [DONE]\n\n");
    res.end();
  }
});

app.listen(PORT, () => console.log(`GuardRAG server listening on http://localhost:${PORT}`));
