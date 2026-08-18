import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RagClient } from "@guardrag/core";
import { useRagChat, type UiMessage, type UseRagChatOptions } from "./useRagChat.js";
import { SourceList, renderWithCitations } from "./Citations.js";
import { injectStyles } from "./styles.js";

/**
 * `useLayoutEffect` warns during server rendering, so fall back to `useEffect`
 * on the server. Scroll positioning only matters in the browser anyway.
 */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface RagChatProps extends Omit<UseRagChatOptions, "client"> {
  client: RagClient;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  /** Clickable starter questions, shown until the first user message. */
  suggestions?: string[];
  theme?: "light" | "dark" | "auto";
  /** Show the retrieved-passage panel under each answer. Default true. */
  showSources?: boolean;
  /** Small print under the composer. */
  disclaimer?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Override any CSS variable, e.g. `{ "--gr-accent": "#16a34a" }`. */
  cssVars?: Record<string, string>;
}

/**
 * A complete, accessible chat panel. Works with either a local `RagEngine` or
 * an `HttpBackend` — it only depends on the `RagClient` interface.
 */
export function RagChat({
  client,
  title = "Ask the docs",
  subtitle,
  placeholder = "Ask a question…",
  suggestions = [],
  theme = "auto",
  showSources = true,
  disclaimer,
  className,
  style,
  cssVars,
  ...chatOptions
}: RagChatProps) {
  const { messages, input, setInput, send, stop, reset, isLoading, error } = useRagChat({
    client,
    ...chatOptions,
  });
  const [activeCitation, setActiveCitation] = useState<{ id: string; n: number } | undefined>();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Resolve `theme="auto"` after mount: reading matchMedia during render would
  // produce different markup on server and client and break hydration.
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    injectStyles();
    if (theme !== "auto" || typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(query.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [theme]);

  useIsomorphicLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const resolvedTheme = theme === "auto" ? (systemDark ? "dark" : "light") : theme;

  const hasUserMessage = messages.some((m) => m.role === "user");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void send();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <div
      className={`gr-root${className ? ` ${className}` : ""}`}
      data-theme={resolvedTheme}
      style={{ ...(cssVars as React.CSSProperties), ...style }}
    >
      <div className="gr-header">
        <div>
          <div className="gr-title">{title}</div>
          {subtitle ? <div className="gr-subtitle">{subtitle}</div> : null}
        </div>
        <div className="gr-header-spacer" />
        {hasUserMessage ? (
          <button type="button" className="gr-reset" onClick={reset}>
            New chat
          </button>
        ) : null}
      </div>

      <div className="gr-messages" ref={listRef} role="log" aria-live="polite" aria-busy={isLoading}>
        {messages.map((message) => (
          <Message
            key={message.id}
            message={message}
            showSources={showSources}
            activeCitation={activeCitation?.id === message.id ? activeCitation.n : undefined}
            onCite={(n) => setActiveCitation({ id: message.id, n })}
          />
        ))}
      </div>

      {!hasUserMessage && suggestions.length ? (
        <div className="gr-suggestions">
          {suggestions.map((s) => (
            <button key={s} type="button" className="gr-suggestion" onClick={() => void send(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <div className="gr-error">{error.message}</div> : null}

      <form className="gr-form" onSubmit={submit}>
        <textarea
          ref={inputRef}
          className="gr-input"
          value={input}
          placeholder={placeholder}
          rows={1}
          aria-label="Your question"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {isLoading ? (
          <button type="button" className="gr-send" onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="gr-send" disabled={!input.trim()}>
            Send
          </button>
        )}
      </form>

      {disclaimer ? <div className="gr-footer">{disclaimer}</div> : null}
    </div>
  );
}

function Message({
  message,
  showSources,
  activeCitation,
  onCite,
}: {
  message: UiMessage;
  showSources: boolean;
  activeCitation?: number;
  onCite: (n: number) => void;
}) {
  const isPending = message.streaming && !message.content;
  return (
    <div className="gr-row" data-role={message.role} data-blocked={message.blocked ? "true" : "false"}>
      <div className="gr-bubble">
        {isPending ? (
          <span className="gr-typing" aria-label="Thinking">
            <span />
            <span />
            <span />
          </span>
        ) : message.role === "assistant" ? (
          renderWithCitations(message.content, onCite)
        ) : (
          message.content
        )}
        {showSources && message.role === "assistant" && !message.blocked && message.retrieved?.length ? (
          <SourceList retrieved={message.retrieved} activeCitation={activeCitation} />
        ) : null}
      </div>
    </div>
  );
}
