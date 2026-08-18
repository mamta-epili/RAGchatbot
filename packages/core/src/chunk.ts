/**
 * Sentence-aware chunker. Aims for ~`targetTokens` per chunk with a percentage
 * overlap so context is not lost at boundaries, and never splits mid-sentence.
 * `[Image: caption]` markers survive as standalone units so multimodal hosts can
 * match them against stored images.
 */

export interface ChunkOptions {
  /** Approximate tokens per chunk. Words are counted as ~1.3 tokens. */
  targetTokens?: number;
  /** Fraction of the previous chunk repeated at the start of the next (0..0.5). */
  overlapRatio?: number;
}

const WORDS_TO_TOKENS = 1.3;
const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;

function splitUnits(text: string): string[] {
  const units: string[] = [];
  for (const part of text.split(/(\[Image:[^\]]*\])/g)) {
    if (/^\[Image:[^\]]*\]$/.test(part)) {
      units.push(part.trim());
      continue;
    }
    const sentences = part.match(/[^.!?\n]+[.!?]+|\S[^.!?\n]*(?:\n|$)/g);
    if (sentences) {
      for (const s of sentences) {
        const t = s.trim();
        if (t) units.push(t);
      }
    } else if (part.trim()) {
      units.push(part.trim());
    }
  }
  return units;
}

export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const targetTokens = options.targetTokens ?? 650;
  const overlapRatio = Math.min(Math.max(options.overlapRatio ?? 0.15, 0), 0.5);
  const targetWords = Math.max(Math.round(targetTokens / WORDS_TO_TOKENS), 20);
  const overlapWords = Math.round(targetWords * overlapRatio);

  const clean = (text || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const chunks: string[] = [];
  let buf: string[] = [];
  let bufWords = 0;

  const flush = () => {
    if (!buf.length) return;
    chunks.push(buf.join(" ").trim());
    if (overlapWords > 0) {
      const tail: string[] = [];
      let w = 0;
      for (let i = buf.length - 1; i >= 0 && w < overlapWords; i--) {
        const unit = buf[i] as string;
        tail.unshift(unit);
        w += wordCount(unit);
      }
      buf = tail;
      bufWords = w;
    } else {
      buf = [];
      bufWords = 0;
    }
  };

  for (const unit of splitUnits(clean)) {
    const uw = wordCount(unit);
    if (bufWords + uw > targetWords && bufWords > 0) flush();
    buf.push(unit);
    bufWords += uw;
  }
  if (buf.length) chunks.push(buf.join(" ").trim());

  return chunks.filter((c) => c.trim().length > 0);
}
