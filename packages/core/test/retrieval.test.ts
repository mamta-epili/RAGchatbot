import { describe, expect, it } from "vitest";
import { KeywordRetriever } from "../src/retrieval/keyword.js";
import { VectorRetriever } from "../src/retrieval/vector.js";
import { HybridRetriever } from "../src/retrieval/hybrid.js";
import { MemoryVectorStore } from "../src/stores/memory.js";
import { Ingestor, chunkDocuments } from "../src/ingest.js";
import { DOCS, FakeEmbeddings } from "./fakes.js";

describe("KeywordRetriever", () => {
  it("ranks the relevant chunk first", async () => {
    const r = new KeywordRetriever(chunkDocuments(DOCS));
    const hits = await r.retrieve("frame warranty", { topK: 2 });
    expect(hits[0]?.source).toBe("Warranty");
    expect(hits[0]?.n).toBe(1);
    expect(hits[0]?.score).toBeGreaterThan(0);
  });

  it("returns nothing for a query with no overlap", async () => {
    const r = new KeywordRetriever(chunkDocuments(DOCS));
    expect(await r.retrieve("quantum chromodynamics", { topK: 3 })).toEqual([]);
  });

  it("honours metadata filters", async () => {
    const r = new KeywordRetriever(chunkDocuments(DOCS));
    const hits = await r.retrieve("warranty battery", { topK: 5, filter: { documentId: "battery" } });
    expect(hits.every((h) => h.metadata?.documentId === "battery")).toBe(true);
  });
});

describe("MemoryVectorStore + VectorRetriever", () => {
  it("round-trips documents through ingest and search", async () => {
    const embeddings = new FakeEmbeddings();
    const store = new MemoryVectorStore();
    const report = await new Ingestor(embeddings, store).ingest(DOCS);

    expect(report.documents).toBe(2);
    expect(store.size).toBe(report.chunks);

    const hits = await new VectorRetriever(embeddings, store).retrieve("battery range", { topK: 2 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.score).toBeGreaterThan(0);
  });

  it("serialises and restores the index", async () => {
    const embeddings = new FakeEmbeddings();
    const store = new MemoryVectorStore();
    await new Ingestor(embeddings, store).ingest(DOCS);
    const restored = MemoryVectorStore.fromJSON(store.toJSON());
    expect(restored.size).toBe(store.size);
  });
});

describe("HybridRetriever", () => {
  it("fuses results from both retrievers", async () => {
    const embeddings = new FakeEmbeddings();
    const store = new MemoryVectorStore();
    await new Ingestor(embeddings, store).ingest(DOCS);

    const hybrid = new HybridRetriever([
      new VectorRetriever(embeddings, store),
      new KeywordRetriever(chunkDocuments(DOCS)),
    ]);
    const hits = await hybrid.retrieve("frame warranty", { topK: 3 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.map((h) => h.n)).toEqual(hits.map((_, i) => i + 1));
  });

  it("survives a failing retriever", async () => {
    const broken = {
      name: "broken",
      retrieve: async () => {
        throw new Error("nope");
      },
    };
    const hybrid = new HybridRetriever([broken, new KeywordRetriever(chunkDocuments(DOCS))]);
    const hits = await hybrid.retrieve("warranty", { topK: 2 });
    expect(hits.length).toBeGreaterThan(0);
  });
});
