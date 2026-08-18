import { buildSystemPrompt, buildUserMessage, trimHistory, type SystemPromptOptions } from "./prompt.js";
import type {
  AskRequest,
  AskResult,
  ChatMessage,
  Guardrail,
  GuardrailContext,
  GuardrailEvent,
  GuardrailStage,
  GuardrailVerdict,
  LLMProvider,
  RagClient,
  RetrievedChunk,
  Retriever,
  StreamEvent,
} from "./types.js";
import { defaultGuardrails, type DefaultGuardrailOptions } from "./guardrails/builtins.js";
import { RagError } from "./util/errors.js";

export interface RagEngineOptions {
  /** Where passages come from: vector, keyword or hybrid. */
  retriever: Retriever;
  /** The model that writes the answer. */
  llm: LLMProvider;
  /** Full guardrail stack. Omit to use `defaultGuardrails()`. */
  guardrails?: Guardrail[];
  /** Tweak the default stack instead of replacing it. */
  guardrailOptions?: DefaultGuardrailOptions;
  prompt?: SystemPromptOptions;
  /** Passages to retrieve per question. Default 5. */
  topK?: number;
  /** Similarity floor applied at retrieval time. Default 0.25. */
  minScore?: number;
  /** Prior turns kept in the prompt. Default 6. */
  historyLimit?: number;
  temperature?: number;
  maxTokens?: number;
  /** Called for every guardrail action — wire this to your logger. */
  onGuardrailEvent?: (event: GuardrailEvent) => void;
}

/**
 * The local RAG pipeline.
 *
 *   input guardrails -> retrieve -> retrieval guardrails (grounding gate)
 *   -> generate -> output guardrails
 *
 * Guardrails run in registration order and short-circuit on the first block, so
 * an abusive or off-topic message never reaches a paid API.
 */
export class RagEngine implements RagClient {
  private readonly guardrails: Guardrail[];

  constructor(private readonly options: RagEngineOptions) {
    this.guardrails = options.guardrails ?? defaultGuardrails(options.guardrailOptions);
  }

  get retriever(): Retriever {
    return this.options.retriever;
  }

  async ask(request: AskRequest): Promise<AskResult> {
    const started = Date.now();
    const events: GuardrailEvent[] = [];
    const history = trimHistory(request.history ?? [], this.options.historyLimit ?? 6);
    const ctx: GuardrailContext = {
      userId: request.userId,
      history,
      topic: this.options.prompt?.topic,
    };

    // ---- 1. Input guardrails ------------------------------------------------
    const input = await this.runStage("input", request.question, ctx, events);
    if (input.blocked) {
      return this.blockedResult(input.blocked, events, [], started, started);
    }
    const question = input.text;

    // ---- 2. Retrieval -------------------------------------------------------
    const retrievalStart = Date.now();
    let retrieved: RetrievedChunk[] = [];
    try {
      retrieved = await this.options.retriever.retrieve(question, {
        topK: request.topK ?? this.options.topK ?? 5,
        minScore: this.options.minScore ?? 0.25,
        filter: request.filter,
        signal: request.signal,
      });
    } catch (e) {
      throw e instanceof RagError ? e : new RagError("retrieval", `Retrieval failed: ${String(e)}`, { cause: e });
    }
    const retrievalMs = Date.now() - retrievalStart;
    ctx.retrieved = retrieved;

    // ---- 3. Retrieval guardrails (the grounding / on-topic gate) ------------
    const gate = await this.runRetrievalStage(retrieved, ctx, events);
    if (gate) {
      return this.blockedResult(gate, events, retrieved, started, started + retrievalMs);
    }

    // ---- 4. Generation ------------------------------------------------------
    const genStart = Date.now();
    const messages = this.buildMessages(question, retrieved, history);
    let answer = await this.options.llm.generate({
      system: buildSystemPrompt(this.options.prompt),
      messages,
      temperature: this.options.temperature ?? 0.2,
      maxTokens: this.options.maxTokens ?? 1024,
      signal: request.signal,
    });
    const generationMs = Date.now() - genStart;

    // ---- 5. Output guardrails ----------------------------------------------
    const output = await this.runStage("output", answer, ctx, events);
    if (output.blocked) {
      return {
        answer: output.blocked.message,
        blocked: true,
        blockedBy: output.blocked.event,
        events,
        retrieved,
        timings: { retrieval: retrievalMs, generation: generationMs, total: Date.now() - started },
      };
    }
    answer = output.text;

    return {
      answer,
      blocked: false,
      events,
      retrieved,
      timings: { retrieval: retrievalMs, generation: generationMs, total: Date.now() - started },
    };
  }

  /**
   * Streaming variant. Guardrails still run on the *complete* answer, so a
   * blocked output arrives as a `guardrail` event followed by a `done` result
   * whose answer is the refusal — clients should render `done.result.answer`
   * as the final message rather than the accumulated tokens.
   */
  async *askStream(request: AskRequest): AsyncIterable<StreamEvent> {
    if (!this.options.llm.stream) {
      const result = await this.ask(request);
      if (result.retrieved.length) yield { type: "retrieval", retrieved: result.retrieved };
      if (!result.blocked) yield { type: "token", token: result.answer };
      yield { type: "done", result };
      return;
    }

    const started = Date.now();
    const events: GuardrailEvent[] = [];
    const history = trimHistory(request.history ?? [], this.options.historyLimit ?? 6);
    const ctx: GuardrailContext = {
      userId: request.userId,
      history,
      topic: this.options.prompt?.topic,
    };

    const input = await this.runStage("input", request.question, ctx, events);
    for (const e of events) yield { type: "guardrail", event: e };
    if (input.blocked) {
      yield { type: "done", result: this.blockedResult(input.blocked, events, [], started, started) };
      return;
    }

    const retrievalStart = Date.now();
    const retrieved = await this.options.retriever.retrieve(input.text, {
      topK: request.topK ?? this.options.topK ?? 5,
      minScore: this.options.minScore ?? 0.25,
      filter: request.filter,
      signal: request.signal,
    });
    const retrievalMs = Date.now() - retrievalStart;
    ctx.retrieved = retrieved;
    yield { type: "retrieval", retrieved };

    const gate = await this.runRetrievalStage(retrieved, ctx, events);
    if (gate) {
      yield { type: "guardrail", event: gate.event };
      yield {
        type: "done",
        result: this.blockedResult(gate, events, retrieved, started, started + retrievalMs),
      };
      return;
    }

    const genStart = Date.now();
    let buffer = "";
    for await (const token of this.options.llm.stream({
      system: buildSystemPrompt(this.options.prompt),
      messages: this.buildMessages(input.text, retrieved, history),
      temperature: this.options.temperature ?? 0.2,
      maxTokens: this.options.maxTokens ?? 1024,
      signal: request.signal,
    })) {
      buffer += token;
      yield { type: "token", token };
    }
    const generationMs = Date.now() - genStart;

    const before = events.length;
    const output = await this.runStage("output", buffer, ctx, events);
    for (const e of events.slice(before)) yield { type: "guardrail", event: e };

    const result: AskResult = output.blocked
      ? {
          answer: output.blocked.message,
          blocked: true,
          blockedBy: output.blocked.event,
          events,
          retrieved,
          timings: { retrieval: retrievalMs, generation: generationMs, total: Date.now() - started },
        }
      : {
          answer: output.text,
          blocked: false,
          events,
          retrieved,
          timings: { retrieval: retrievalMs, generation: generationMs, total: Date.now() - started },
        };
    yield { type: "done", result };
  }

  // ------------------------------------------------------------------ private

  private buildMessages(
    question: string,
    retrieved: RetrievedChunk[],
    history: ChatMessage[],
  ): ChatMessage[] {
    return [...history, { role: "user" as const, content: buildUserMessage(question, retrieved) }];
  }

  private record(
    stage: GuardrailStage,
    guardrail: string,
    verdict: Extract<GuardrailVerdict, { action: "block" | "rewrite" }>,
    events: GuardrailEvent[],
  ): GuardrailEvent {
    const event: GuardrailEvent = {
      stage,
      guardrail,
      action: verdict.action,
      category: verdict.action === "block" ? verdict.category : verdict.category,
      detail: verdict.detail,
    };
    events.push(event);
    this.options.onGuardrailEvent?.(event);
    return event;
  }

  private async runStage(
    stage: "input" | "output",
    text: string,
    ctx: GuardrailContext,
    events: GuardrailEvent[],
  ): Promise<{ text: string; blocked?: { message: string; event: GuardrailEvent } }> {
    let current = text;
    for (const rail of this.guardrails) {
      const check = stage === "input" ? rail.checkInput : rail.checkOutput;
      if (!check) continue;
      const verdict = await check.call(rail, current, ctx);
      if (verdict.action === "block") {
        return { text: current, blocked: { message: verdict.message, event: this.record(stage, rail.name, verdict, events) } };
      }
      if (verdict.action === "rewrite") {
        this.record(stage, rail.name, verdict, events);
        current = verdict.text;
      }
    }
    return { text: current };
  }

  private async runRetrievalStage(
    retrieved: RetrievedChunk[],
    ctx: GuardrailContext,
    events: GuardrailEvent[],
  ): Promise<{ message: string; event: GuardrailEvent } | undefined> {
    for (const rail of this.guardrails) {
      if (!rail.checkRetrieval) continue;
      const verdict = await rail.checkRetrieval(retrieved, ctx);
      if (verdict.action === "block") {
        return { message: verdict.message, event: this.record("retrieval", rail.name, verdict, events) };
      }
    }
    return undefined;
  }

  private blockedResult(
    blocked: { message: string; event: GuardrailEvent },
    events: GuardrailEvent[],
    retrieved: RetrievedChunk[],
    started: number,
    retrievalDoneAt: number,
  ): AskResult {
    return {
      answer: blocked.message,
      blocked: true,
      blockedBy: blocked.event,
      events,
      retrieved,
      timings: { retrieval: retrievalDoneAt - started, generation: 0, total: Date.now() - started },
    };
  }
}
