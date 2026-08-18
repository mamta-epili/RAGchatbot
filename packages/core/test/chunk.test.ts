import { describe, expect, it } from "vitest";
import { chunkText } from "../src/chunk.js";

describe("chunkText", () => {
  it("returns nothing for empty input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n  ")).toEqual([]);
  });

  it("keeps short text as a single chunk", () => {
    expect(chunkText("One short sentence.")).toEqual(["One short sentence."]);
  });

  it("splits long text into multiple overlapping chunks", () => {
    const text = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} about batteries.`).join(" ");
    const chunks = chunkText(text, { targetTokens: 130, overlapRatio: 0.2 });
    expect(chunks.length).toBeGreaterThan(1);
    // Overlap means the tail of chunk n reappears at the head of chunk n+1.
    const tailWord = (chunks[0] as string).split(" ").slice(-3).join(" ");
    expect(chunks[1]).toContain(tailWord);
  });

  it("never splits inside a sentence", () => {
    const chunks = chunkText(
      Array.from({ length: 80 }, () => "The quick brown fox jumps over the lazy dog.").join(" "),
      { targetTokens: 60 },
    );
    for (const c of chunks) expect(c.trim()).toMatch(/[.!?]$/);
  });

  it("preserves [Image: ...] markers intact", () => {
    const chunks = chunkText("Intro text. [Image: exploded view of the motor] Outro text.");
    expect(chunks.join(" ")).toContain("[Image: exploded view of the motor]");
  });
});
