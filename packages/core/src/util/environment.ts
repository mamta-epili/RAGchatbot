import { RagError } from "./errors.js";

/**
 * True only in a real browser document. Deliberately narrow: Deno, Bun,
 * Cloudflare Workers, Vercel/Netlify edge and Supabase Edge Functions all have
 * `fetch` but no `document`, and they are safe places to hold a key.
 */
export function isBrowser(): boolean {
  return (
    typeof globalThis === "object" &&
    typeof (globalThis as { window?: unknown }).window !== "undefined" &&
    typeof (globalThis as { document?: unknown }).document !== "undefined"
  );
}

/**
 * Refuses to construct anything that holds a provider secret inside a browser.
 *
 * Frontend bundlers inline every `VITE_*` / `NEXT_PUBLIC_*` / `REACT_APP_*`
 * value into the JavaScript users download, so a key passed here would be
 * readable by any visitor — and keys scraped this way get abused within hours.
 * Failing loudly at construction is the only reliable way to stop that: a
 * documented warning gets skimmed, an exception does not.
 *
 * The safe pattern is to keep the secret on a server and point the browser at
 * it with `createRagClient({ url: "/api/rag" })`.
 *
 * An empty key is allowed through, so a same-origin gateway that injects
 * credentials server-side (`openAICompatible({ baseUrl: "/llm", apiKey: "" })`)
 * still works from the browser.
 */
export function assertKeyNotInBrowser(what: string, apiKey: string | undefined): void {
  if (!apiKey || !isBrowser()) return;
  throw new RagError(
    "key_in_browser",
    `${what} was given an API key inside a browser. Anything in frontend JavaScript is public, ` +
      `so this key would be readable by every visitor. Run the pipeline on a server and connect ` +
      `the browser to it instead:\n\n` +
      `  // server\n` +
      `  const engine = new RagEngine({ llm: new OpenAILLM({ apiKey: process.env.LLM_API_KEY }), ... });\n\n` +
      `  // browser\n` +
      `  const client = createRagClient({ url: "/api/rag" });\n\n` +
      `See https://github.com/mamta-epili/RAGchatbot/blob/main/SECURITY.md`,
  );
}
