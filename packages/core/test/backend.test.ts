import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpBackend, normalizeResult } from "../src/backend.js";

afterEach(() => vi.unstubAllGlobals());

describe("HttpBackend", () => {
  it("posts the request and normalises the response", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.question).toBe("hi");
      return new Response(JSON.stringify({ answer: "hello", retrieved: [{ text: "t" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const backend = new HttpBackend({ url: "https://api.test/rag", headers: { authorization: "Bearer x" } });
    const result = await backend.ask({ question: "hi" });

    expect(result.answer).toBe("hello");
    expect(result.retrieved[0]?.n).toBe(1);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("surfaces server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 500 })),
    );
    const backend = new HttpBackend({ url: "https://api.test/rag" });
    await expect(backend.ask({ question: "hi" })).rejects.toThrow(/500/);
  });
});

describe("normalizeResult", () => {
  it("fills in defaults and numbers passages", () => {
    const r = normalizeResult({ answer: "a", retrieved: [{ text: "x" }, { text: "y" }] });
    expect(r.blocked).toBe(false);
    expect(r.events).toEqual([]);
    expect(r.retrieved.map((c) => c.n)).toEqual([1, 2]);
  });

  it("throws on an error payload", () => {
    expect(() => normalizeResult({ error: "nope" })).toThrow("nope");
  });
});
