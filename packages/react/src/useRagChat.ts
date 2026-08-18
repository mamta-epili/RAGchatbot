import { useCallback, useMemo, useRef, useState } from "react";
import type { AskResult, GuardrailEvent, RagClient, RetrievedChunk } from "@guardrag/core";

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Passages the answer was grounded in, for the citation panel. */
  retrieved?: RetrievedChunk[];
  /** True when a guardrail produced this message instead of the model. */
  blocked?: boolean;
  guardrail?: GuardrailEvent;
  /** True while tokens are still arriving. */
  streaming?: boolean;
  createdAt: number;
}

export interface UseRagChatOptions {
  client: RagClient;
  /** Shown as the first assistant message. */
  greeting?: string;
  /** Stable id for per-user rate limiting. */
  userId?: string;
  /** Stream tokens when the client supports it. Default true. */
  stream?: boolean;
  /** Turns of history sent with each question. Default 6. */
  historyLimit?: number;
  onResult?: (result: AskResult) => void;
  onError?: (error: Error) => void;
}

export interface UseRagChatReturn {
  messages: UiMessage[];
  input: string;
  setInput: (value: string) => void;
  send: (text?: string) => Promise<void>;
  stop: () => void;
  reset: () => void;
  isLoading: boolean;
  error: Error | null;
}

const uid = (): string => Math.random().toString(36).slice(2, 10);

/**
 * Headless chat state. Use this when you want your own UI but not your own
 * plumbing — it handles history, streaming, cancellation and guardrail results.
 */
export function useRagChat(options: UseRagChatOptions): UseRagChatReturn {
  const { client, greeting, userId, stream = true, historyLimit = 6 } = options;

  const initial = useMemo<UiMessage[]>(
    () =>
      greeting
        ? [{ id: "greeting", role: "assistant" as const, content: greeting, createdAt: Date.now() }]
        : [],
    [greeting],
  );

  const [messages, setMessages] = useState<UiMessage[]>(initial);
  const [input, setInput] = useState("");
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
  }, []);

  const reset = useCallback(() => {
    stop();
    setMessages(initial);
    setInput("");
    setError(null);
  }, [initial, stop]);

  const send = useCallback(
    async (text?: string) => {
      const question = (text ?? input).trim();
      if (!question || isLoading) return;

      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setInput("");
      setLoading(true);

      const userMessage: UiMessage = {
        id: uid(),
        role: "user",
        content: question,
        createdAt: Date.now(),
      };
      const assistantId = uid();

      // Snapshot history before appending, so the model never sees the pending turn.
      const history = messages
        .filter((m) => m.id !== "greeting" && !m.blocked)
        .slice(-historyLimit)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [
        ...prev,
        userMessage,
        { id: assistantId, role: "assistant", content: "", streaming: true, createdAt: Date.now() },
      ]);

      const patch = (update: Partial<UiMessage>) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...update } : m)));

      try {
        if (stream && client.askStream) {
          let buffer = "";
          for await (const event of client.askStream({
            question,
            history,
            userId,
            signal: controller.signal,
          })) {
            if (event.type === "token") {
              buffer += event.token;
              patch({ content: buffer });
            } else if (event.type === "retrieval") {
              patch({ retrieved: event.retrieved });
            } else if (event.type === "done") {
              patch({
                content: event.result.answer,
                retrieved: event.result.retrieved,
                blocked: event.result.blocked,
                guardrail: event.result.blockedBy,
                streaming: false,
              });
              options.onResult?.(event.result);
            } else if (event.type === "error") {
              throw new Error(event.error);
            }
          }
        } else {
          const result = await client.ask({
            question,
            history,
            userId,
            signal: controller.signal,
          });
          patch({
            content: result.answer,
            retrieved: result.retrieved,
            blocked: result.blocked,
            guardrail: result.blockedBy,
            streaming: false,
          });
          options.onResult?.(result);
        }
      } catch (e) {
        if (controller.signal.aborted) {
          patch({ streaming: false });
        } else {
          const err = e instanceof Error ? e : new Error(String(e));
          setError(err);
          options.onError?.(err);
          patch({
            content: "Something went wrong reaching the assistant. Please try again.",
            streaming: false,
          });
        }
      } finally {
        patch({ streaming: false });
        setLoading(false);
        abortRef.current = null;
      }
    },
    [client, historyLimit, input, isLoading, messages, options, stream, userId],
  );

  return { messages, input, setInput, send, stop, reset, isLoading, error };
}
