import {
  createRag,
  createRagClient,
  type AskResult,
  type ChatMessage,
  type RagClient,
  type RetrievedChunk,
  type SourceDocument,
} from "@guardrag/core";
import { WIDGET_CSS } from "./css.js";

export interface WidgetConfig {
  /** Your backend endpoint. Preferred: keys stay on your server. */
  endpoint?: string;
  headers?: Record<string, string>;
  /** Browser-direct mode (demos only — the key is visible to visitors). */
  provider?: "gemini" | "openai" | "anthropic" | "openai-compatible";
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  /** Documents for browser-direct mode, or a URL returning `SourceDocument[]`. */
  documents?: SourceDocument[];
  documentsUrl?: string;
  topic?: string;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  greeting?: string;
  suggestions?: string[];
  theme?: "light" | "dark" | "auto";
  showSources?: boolean;
  disclaimer?: string;
  /** Render as a floating launcher bubble instead of an inline panel. */
  launcher?: boolean;
  /** Pass a ready-made client instead of any of the above. */
  client?: RagClient;
}

interface Turn {
  role: "user" | "assistant";
  content: string;
  retrieved?: RetrievedChunk[];
  blocked?: boolean;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Render `[1]`, `[2,3]` markers as citation chips. Input is escaped first. */
function withCitations(text: string): string {
  return esc(text).replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_m, group: string) =>
    group
      .split(",")
      .map((n) => `<button class="gr-cite" data-cite="${n.trim()}">${n.trim()}</button>`)
      .join(""),
  );
}

/**
 * `<rag-chat>` — a framework-free chat widget in a shadow root, so host page CSS
 * can never break it and its own CSS can never leak out.
 *
 * ```html
 * <script type="module" src="https://cdn.jsdelivr.net/npm/@guardrag/embed/dist/guardrag.global.js"></script>
 * <rag-chat endpoint="/api/rag" title="Ask the docs"></rag-chat>
 * ```
 */
export class RagChatElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return ["endpoint", "title", "subtitle", "placeholder", "greeting", "theme", "topic", "launcher"];
  }

  private root: ShadowRoot;
  private client?: RagClient;
  private ready: Promise<void> = Promise.resolve();
  private turns: Turn[] = [];
  private loading = false;
  private open = false;
  private config: WidgetConfig = {};
  private controller?: AbortController;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
  }

  /** Programmatic configuration. Overrides HTML attributes. */
  configure(config: WidgetConfig): void {
    this.config = { ...this.config, ...config };
    this.setup();
    this.render();
  }

  connectedCallback(): void {
    this.config = { ...this.readAttributes(), ...this.config };
    this.setup();
    this.render();
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    this.config = { ...this.readAttributes(), ...this.config };
    this.render();
  }

  private readAttributes(): WidgetConfig {
    const attr = (name: string): string | undefined => this.getAttribute(name) ?? undefined;
    const json = <T,>(name: string): T | undefined => {
      const raw = attr(name);
      if (!raw) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return undefined;
      }
    };
    return {
      endpoint: attr("endpoint"),
      provider: attr("provider") as WidgetConfig["provider"],
      apiKey: attr("api-key"),
      model: attr("model"),
      baseUrl: attr("base-url"),
      documentsUrl: attr("documents-url"),
      documents: json<SourceDocument[]>("documents"),
      topic: attr("topic"),
      title: attr("title") ?? "Ask the docs",
      subtitle: attr("subtitle"),
      placeholder: attr("placeholder") ?? "Ask a question…",
      greeting: attr("greeting"),
      suggestions: json<string[]>("suggestions") ?? attr("suggestions")?.split("|").filter(Boolean),
      theme: (attr("theme") as WidgetConfig["theme"]) ?? "auto",
      showSources: attr("show-sources") !== "false",
      disclaimer: attr("disclaimer"),
      launcher: this.hasAttribute("launcher"),
      headers: json<Record<string, string>>("headers"),
    };
  }

  private setup(): void {
    const c = this.config;
    if (c.client) {
      this.client = c.client;
      return;
    }
    if (c.endpoint) {
      this.client = createRagClient({ url: c.endpoint, headers: c.headers });
      return;
    }
    if (c.provider && c.apiKey) {
      this.ready = (async () => {
        const documents = c.documents ?? (c.documentsUrl ? await this.loadDocuments(c.documentsUrl) : []);
        const { client, ready } = createRag({
          llm: {
            provider: c.provider as "openai",
            apiKey: c.apiKey as string,
            model: c.model,
            baseUrl: c.baseUrl,
            allowBrowser: true,
          },
          embeddings: c.provider === "anthropic" ? false : undefined,
          documents,
          prompt: { topic: c.topic },
        });
        await ready;
        this.client = client;
        this.render();
      })();
    }
  }

  private async loadDocuments(url: string): Promise<SourceDocument[]> {
    try {
      const res = await fetch(url);
      return (await res.json()) as SourceDocument[];
    } catch {
      return [];
    }
  }

  private history(): ChatMessage[] {
    return this.turns.filter((t) => !t.blocked).slice(-6).map((t) => ({ role: t.role, content: t.content }));
  }

  private async send(question: string): Promise<void> {
    const q = question.trim();
    if (!q || this.loading) return;
    await this.ready;
    if (!this.client) {
      this.turns.push({
        role: "assistant",
        content: "This widget is not configured. Set an `endpoint`, or a `provider` plus `api-key`.",
        blocked: true,
      });
      this.render();
      return;
    }

    const history = this.history();
    this.turns.push({ role: "user", content: q });
    this.loading = true;
    this.render();

    this.controller = new AbortController();
    try {
      const result: AskResult = await this.client.ask({
        question: q,
        history,
        signal: this.controller.signal,
      });
      this.turns.push({
        role: "assistant",
        content: result.answer,
        retrieved: result.retrieved,
        blocked: result.blocked,
      });
      this.dispatchEvent(new CustomEvent("rag-answer", { detail: result, bubbles: true }));
    } catch (e) {
      this.turns.push({
        role: "assistant",
        content: "Something went wrong reaching the assistant. Please try again.",
        blocked: true,
      });
      this.dispatchEvent(new CustomEvent("rag-error", { detail: e, bubbles: true }));
    } finally {
      this.loading = false;
      this.controller = undefined;
      this.render();
    }
  }

  /** Clear the transcript. */
  reset(): void {
    this.controller?.abort();
    this.turns = [];
    this.render();
  }

  private render(): void {
    const c = this.config;
    const theme =
      c.theme === "auto"
        ? window.matchMedia?.("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : c.theme ?? "light";

    const greeting = c.greeting
      ? `<div class="gr-row" data-role="assistant"><div class="gr-bubble">${esc(c.greeting)}</div></div>`
      : "";

    const turns = this.turns
      .map((t) => {
        const body = t.role === "assistant" ? withCitations(t.content) : esc(t.content);
        const sources =
          c.showSources !== false && t.retrieved?.length && !t.blocked
            ? `<details class="gr-sources"><summary>Sources (${t.retrieved.length})</summary>${t.retrieved
                .map(
                  (r) =>
                    `<div class="gr-source" data-n="${r.n}"><div class="gr-source-head">[${r.n}] ${esc(
                      r.source ?? "untitled",
                    )} · ${(r.score * 100).toFixed(0)}% match</div><div class="gr-source-text">${esc(
                      r.text.slice(0, 320),
                    )}</div></div>`,
                )
                .join("")}</details>`
            : "";
        return `<div class="gr-row" data-role="${t.role}" data-blocked="${t.blocked ? "true" : "false"}"><div class="gr-bubble">${body}${sources}</div></div>`;
      })
      .join("");

    const typing = this.loading
      ? `<div class="gr-row" data-role="assistant"><div class="gr-bubble"><span class="gr-typing"><span></span><span></span><span></span></span></div></div>`
      : "";

    const suggestions =
      !this.turns.length && c.suggestions?.length
        ? `<div class="gr-suggestions">${c.suggestions
            .map((s) => `<button class="gr-suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`)
            .join("")}</div>`
        : "";

    const panel = `
      <div class="gr-root" data-theme="${theme}" part="panel">
        <div class="gr-header">
          <div>
            <div class="gr-title">${esc(c.title ?? "Ask the docs")}</div>
            ${c.subtitle ? `<div class="gr-subtitle">${esc(c.subtitle)}</div>` : ""}
          </div>
          <div class="gr-header-spacer"></div>
          ${this.turns.length ? `<button class="gr-reset" data-action="reset">New chat</button>` : ""}
          ${c.launcher ? `<button class="gr-reset" data-action="close" aria-label="Close">✕</button>` : ""}
        </div>
        <div class="gr-messages" role="log" aria-live="polite">${greeting}${turns}${typing}</div>
        ${suggestions}
        <form class="gr-form">
          <textarea class="gr-input" rows="1" aria-label="Your question" placeholder="${esc(
            c.placeholder ?? "Ask a question…",
          )}"></textarea>
          <button class="gr-send" type="submit">Send</button>
        </form>
        ${c.disclaimer ? `<div class="gr-footer">${esc(c.disclaimer)}</div>` : ""}
      </div>`;

    this.root.innerHTML = `<style>${WIDGET_CSS}</style>${
      c.launcher
        ? `<div class="gr-launcher-wrap" data-open="${this.open}">
             ${this.open ? panel : ""}
             <button class="gr-launcher" data-action="toggle" aria-label="Open chat">${this.open ? "✕" : "💬"}</button>
           </div>`
        : panel
    }`;

    this.bind();
  }

  private bind(): void {
    const form = this.root.querySelector<HTMLFormElement>(".gr-form");
    const input = this.root.querySelector<HTMLTextAreaElement>(".gr-input");
    const list = this.root.querySelector<HTMLElement>(".gr-messages");
    if (list) list.scrollTop = list.scrollHeight;

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const value = input?.value ?? "";
      if (input) input.value = "";
      void this.send(value);
    });

    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        form?.requestSubmit();
      }
    });

    this.root.querySelectorAll<HTMLElement>("[data-suggest]").forEach((el) =>
      el.addEventListener("click", () => void this.send(el.dataset.suggest ?? "")),
    );

    this.root.querySelectorAll<HTMLElement>("[data-action]").forEach((el) =>
      el.addEventListener("click", () => {
        const action = el.dataset.action;
        if (action === "reset") this.reset();
        if (action === "toggle") {
          this.open = !this.open;
          this.render();
        }
        if (action === "close") {
          this.open = false;
          this.render();
        }
      }),
    );

    // Citation chip -> open the sources panel and highlight the passage.
    this.root.querySelectorAll<HTMLElement>("[data-cite]").forEach((el) =>
      el.addEventListener("click", () => {
        const n = el.dataset.cite;
        const details = el.closest(".gr-bubble")?.querySelector<HTMLDetailsElement>(".gr-sources");
        if (details) details.open = true;
        const target = el.closest(".gr-bubble")?.querySelector<HTMLElement>(`.gr-source[data-n="${n}"]`);
        target?.setAttribute("data-active", "true");
        target?.scrollIntoView({ block: "nearest" });
      }),
    );

    if (!this.config.launcher || this.open) input?.focus();
  }
}

/** Register `<rag-chat>`. Safe to call more than once. */
export function defineRagChat(tag = "rag-chat"): void {
  if (typeof window === "undefined" || typeof customElements === "undefined") return;
  if (!customElements.get(tag)) customElements.define(tag, RagChatElement);
}
