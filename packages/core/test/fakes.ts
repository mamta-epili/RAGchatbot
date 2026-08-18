import type { EmbeddingProvider, GenerateRequest, LLMProvider } from "../src/types.js";

/** Deterministic bag-of-characters embedding — no network, stable across runs. */
export class FakeEmbeddings implements EmbeddingProvider {
  readonly name = "fake";
  readonly dimensions = 26;
  calls = 0;

  async embed(texts: string[]): Promise<number[][]> {
    this.calls += texts.length;
    return texts.map((t) => {
      const v = new Array<number>(26).fill(0);
      for (const ch of t.toLowerCase()) {
        const i = ch.charCodeAt(0) - 97;
        if (i >= 0 && i < 26) v[i] = (v[i] as number) + 1;
      }
      const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
      return v.map((x) => x / n);
    });
  }
}

export class FakeLLM implements LLMProvider {
  readonly name = "fake";
  readonly model = "fake-1";
  calls: GenerateRequest[] = [];

  constructor(private readonly reply: string = "The range is 95 km [1].") {}

  async generate(request: GenerateRequest): Promise<string> {
    this.calls.push(request);
    return this.reply;
  }

  async *stream(request: GenerateRequest): AsyncIterable<string> {
    this.calls.push(request);
    for (const word of this.reply.split(" ")) yield `${word} `;
  }
}

export const DOCS = [
  {
    id: "battery",
    title: "Battery & Range",
    text: "The Helios uses a 720 Wh removable battery. On pedal-assist, expected range is about 95 km on a single charge. A full charge takes roughly 4 hours.",
  },
  {
    id: "warranty",
    title: "Warranty",
    text: "Every Helios includes a 2-year comprehensive warranty covering electronics. The frame carries a 5-year warranty.",
  },
];
