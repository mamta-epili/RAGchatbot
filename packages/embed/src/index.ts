/**
 * @guardrag/embed — framework-free `<rag-chat>` custom element.
 *
 * The IIFE build (`dist/guardrag.global.js`) registers the element on load and
 * exposes `window.GuardRag` for programmatic setup.
 */
import { RagChatElement, defineRagChat, type WidgetConfig } from "./widget.js";

export { RagChatElement, defineRagChat, type WidgetConfig };
export { WIDGET_CSS } from "./css.js";
// Only the HTTP client is re-exported: a browser bundle must never construct
// a provider with an API key. Use @guardrag/core on your server for that.
export { createRagClient } from "@guardrag/core";

/** Create and mount a widget imperatively. */
export function mountRagChat(
  target: string | HTMLElement,
  config: WidgetConfig,
): RagChatElement {
  defineRagChat();
  const host = typeof target === "string" ? document.querySelector(target) : target;
  if (!host) throw new Error(`mountRagChat: target not found: ${String(target)}`);
  const el = document.createElement("rag-chat") as RagChatElement;
  host.appendChild(el);
  el.configure(config);
  return el;
}

// Auto-register when loaded via <script>, so plain HTML works with no JS glue.
defineRagChat();
