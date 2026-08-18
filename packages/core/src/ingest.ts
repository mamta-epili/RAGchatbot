import { chunkText, type ChunkOptions } from "./chunk.js";
import type { Chunk, EmbeddingProvider, VectorRecord, VectorStore } from "./types.js";

export interface SourceDocument {
  /** Stable id. Used as the prefix of every chunk id so re-ingest is idempotent. */
  id?: string;
  title: string;
  text: string;
  metadata?: Record<string, unknown>;
}

export interface IngestOptions extends ChunkOptions {
  /** Embeddings requested per API call. Default 32. */
  batchSize?: number;
  onProgress?: (progress: { document: string; chunks: number; done: number; total: number }) => void;
}

export interface IngestReport {
  documents: number;
  chunks: number;
}

const slug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "doc";

/** Chunk -> embed -> upsert. The write half of RAG. */
export class Ingestor {
  constructor(
    private readonly embedder: EmbeddingProvider,
    private readonly store: VectorStore,
  ) {}

  async ingest(documents: SourceDocument[], options: IngestOptions = {}): Promise<IngestReport> {
    const batchSize = options.batchSize ?? 32;
    let totalChunks = 0;
    let done = 0;

    for (const doc of documents) {
      const docId = doc.id ?? slug(doc.title);
      const pieces = chunkText(doc.text, options);
      const records: VectorRecord[] = [];

      for (let i = 0; i < pieces.length; i += batchSize) {
        const batch = pieces.slice(i, i + batchSize);
        const vectors = await this.embedder.embed(batch, { taskType: "document" });
        batch.forEach((text, j) => {
          const vector = vectors[j];
          if (!vector) return;
          records.push({
            id: `${docId}::${i + j}`,
            embedding: vector,
            text,
            source: doc.title,
            metadata: { ...doc.metadata, documentId: docId, chunkIndex: i + j },
          });
        });
      }

      if (records.length) await this.store.upsert(records);
      totalChunks += records.length;
      done += 1;
      options.onProgress?.({
        document: doc.title,
        chunks: records.length,
        done,
        total: documents.length,
      });
    }

    return { documents: documents.length, chunks: totalChunks };
  }
}

/** Chunk documents without embedding them — used by the keyword retriever. */
export function chunkDocuments(documents: SourceDocument[], options: ChunkOptions = {}): Chunk[] {
  const chunks: Chunk[] = [];
  for (const doc of documents) {
    const docId = doc.id ?? slug(doc.title);
    chunkText(doc.text, options).forEach((text, i) => {
      chunks.push({
        id: `${docId}::${i}`,
        text,
        source: doc.title,
        metadata: { ...doc.metadata, documentId: docId, chunkIndex: i },
      });
    });
  }
  return chunks;
}
