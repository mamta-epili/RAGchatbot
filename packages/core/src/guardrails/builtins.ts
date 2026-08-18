import type {
  Guardrail,
  GuardrailCategory,
  GuardrailContext,
  GuardrailVerdict,
  RetrievedChunk,
} from "../types.js";
import { messageFor } from "./messages.js";
import {
  DEFAULT_RULES,
  INJECTION_PATTERNS,
  PII_PATTERNS,
  normalizeForMatching,
  type RulePattern,
} from "./patterns.js";

const allow: GuardrailVerdict = { action: "allow" };

export interface ContentSafetyOptions {
  /** Replace the built-in rule set entirely. */
  rules?: RulePattern[];
  /** Append extra rules to the built-in set. */
  extraRules?: RulePattern[];
  /** Categories to skip. `sexual` involving minors is always enforced. */
  disableCategories?: GuardrailCategory[];
  /** Also scan the model's output (recommended). */
  checkOutput?: boolean;
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/**
 * Pattern-based safety filter for sexual, abusive, hateful, violent, self-harm
 * and illegal content. Runs locally in microseconds and costs nothing.
 */
export function contentSafety(options: ContentSafetyOptions = {}): Guardrail {
  const disabled = new Set(options.disableCategories ?? []);
  const rules = [...(options.rules ?? DEFAULT_RULES), ...(options.extraRules ?? [])].filter(
    (r) => !disabled.has(r.category),
  );

  const scan = (text: string): GuardrailVerdict => {
    const normalized = normalizeForMatching(text);
    for (const rule of rules) {
      if (rule.pattern.test(text) || rule.pattern.test(normalized)) {
        return {
          action: "block",
          category: rule.category,
          message: messageFor(rule.category, options.messages),
          detail: `matched ${rule.category} rule ${rule.pattern.source.slice(0, 60)}`,
        };
      }
    }
    return allow;
  };

  return {
    name: "content-safety",
    checkInput: (text) => scan(text),
    ...(options.checkOutput === false ? {} : { checkOutput: (text: string) => scan(text) }),
  };
}

export interface PromptInjectionOptions {
  extraPatterns?: RegExp[];
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/** Blocks attempts to override the system prompt or exfiltrate it. */
export function promptInjection(options: PromptInjectionOptions = {}): Guardrail {
  const patterns = [...INJECTION_PATTERNS, ...(options.extraPatterns ?? [])];
  return {
    name: "prompt-injection",
    checkInput(text) {
      const normalized = normalizeForMatching(text);
      for (const p of patterns) {
        if (p.test(text) || p.test(normalized)) {
          return {
            action: "block",
            category: "prompt_injection",
            message: messageFor("prompt_injection", options.messages),
            detail: `matched ${p.source.slice(0, 60)}`,
          };
        }
      }
      return allow;
    },
    /** Belt and braces: never let a leaked system prompt marker through. */
    checkOutput(text) {
      if (/\b(system\s+instruction|system\s+prompt)\b\s*[:=]/i.test(text)) {
        return {
          action: "rewrite",
          text: text.replace(/\b(system\s+instruction|system\s+prompt)\b\s*[:=].*/gis, "").trim(),
          category: "prompt_injection",
          detail: "stripped system-prompt echo",
        };
      }
      return allow;
    },
  };
}

export interface PiiRedactionOptions {
  /** Only redact these labels (see PII_PATTERNS). Defaults to all. */
  labels?: string[];
  /** Redact the answer too, in case the knowledge base contains PII. */
  redactOutput?: boolean;
  placeholder?: (label: string) => string;
}

/**
 * Redacts personal data instead of blocking, so a user who pastes their email
 * still gets an answer — the email just never reaches the model provider.
 */
export function piiRedaction(options: PiiRedactionOptions = {}): Guardrail {
  const active = options.labels
    ? PII_PATTERNS.filter((p) => options.labels?.includes(p.label))
    : PII_PATTERNS;
  const placeholder = options.placeholder ?? ((label: string) => `[${label}_REDACTED]`);

  const redact = (text: string): GuardrailVerdict => {
    let out = text;
    const hits: string[] = [];
    for (const { label, pattern } of active) {
      const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
      out = out.replace(re, () => {
        hits.push(label);
        return placeholder(label);
      });
    }
    if (!hits.length) return allow;
    return { action: "rewrite", text: out, detail: `redacted ${[...new Set(hits)].join(", ")}` };
  };

  return {
    name: "pii-redaction",
    checkInput: (text) => redact(text),
    ...(options.redactOutput ? { checkOutput: (text: string) => redact(text) } : {}),
  };
}

export interface LengthLimitOptions {
  maxChars?: number;
  minChars?: number;
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/** Rejects empty or oversized questions before any paid API call happens. */
export function lengthLimit(options: LengthLimitOptions = {}): Guardrail {
  const maxChars = options.maxChars ?? 4000;
  const minChars = options.minChars ?? 1;
  return {
    name: "length-limit",
    checkInput(text) {
      const t = text.trim();
      if (t.length < minChars) {
        return {
          action: "block",
          category: "custom",
          message: "Please type a question.",
          detail: "empty input",
        };
      }
      if (t.length > maxChars) {
        return {
          action: "block",
          category: "too_long",
          message: messageFor("too_long", options.messages),
          detail: `${t.length} > ${maxChars} chars`,
        };
      }
      return allow;
    },
  };
}

export interface RateLimitOptions {
  /** Requests allowed per window, per user. */
  max?: number;
  windowMs?: number;
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/**
 * In-memory sliding-window limiter keyed by `ctx.userId`. Adequate for a single
 * process; use a shared store (Redis) for multi-instance deployments.
 */
export function rateLimit(options: RateLimitOptions = {}): Guardrail {
  const max = options.max ?? 20;
  const windowMs = options.windowMs ?? 60_000;
  const hits = new Map<string, number[]>();

  return {
    name: "rate-limit",
    checkInput(_text, ctx) {
      const key = ctx.userId ?? "anonymous";
      const now = Date.now();
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return {
          action: "block",
          category: "rate_limited",
          message: messageFor("rate_limited", options.messages),
          detail: `${recent.length} requests in ${windowMs}ms`,
        };
      }
      recent.push(now);
      hits.set(key, recent);
      return allow;
    },
  };
}

export interface TopicGateOptions {
  /** Minimum top similarity needed to consider the question in-scope (0..1). */
  minTopScore?: number;
  /** Minimum number of passages above `minTopScore`. */
  minMatches?: number;
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/**
 * The grounding gate — the guardrail that actually keeps the bot on topic.
 * If retrieval found nothing sufficiently similar, the question is outside the
 * knowledge base and we refuse *before* spending a generation call.
 */
export function topicGate(options: TopicGateOptions = {}): Guardrail {
  const minTopScore = options.minTopScore ?? 0.3;
  const minMatches = options.minMatches ?? 1;

  return {
    name: "topic-gate",
    checkRetrieval(retrieved: RetrievedChunk[]) {
      const strong = retrieved.filter((r) => r.score >= minTopScore);
      if (strong.length < minMatches) {
        return {
          action: "block",
          category: "off_topic",
          message: messageFor("off_topic", options.messages),
          detail: `top score ${retrieved[0]?.score ?? 0} < ${minTopScore}`,
        };
      }
      return allow;
    },
  };
}

export interface CitationCheckOptions {
  /** Rewrite to a refusal when the answer cites nothing. */
  requireCitation?: boolean;
  messages?: Partial<Record<GuardrailCategory, string>>;
}

/**
 * Catches ungrounded answers: if the model produced prose with no `[n]` marker,
 * it probably answered from parametric memory rather than the passages.
 */
export function citationCheck(options: CitationCheckOptions = {}): Guardrail {
  return {
    name: "citation-check",
    checkOutput(text, ctx: GuardrailContext) {
      if (!options.requireCitation) return allow;
      if (!ctx.retrieved?.length) return allow;
      if (/\[\d+(?:\s*,\s*\d+)*\]/.test(text)) return allow;
      if (text.trim().length < 40) return allow; // short refusals are fine
      return {
        action: "block",
        category: "ungrounded",
        message: messageFor("ungrounded", options.messages),
        detail: "answer contained no [n] citation",
      };
    },
  };
}

/** Build a guardrail from a plain predicate — the escape hatch for custom rules. */
export function customGuardrail(config: {
  name: string;
  stage?: "input" | "output";
  test: (text: string, ctx: GuardrailContext) => boolean | Promise<boolean>;
  message: string;
  category?: GuardrailCategory;
}): Guardrail {
  const check = async (text: string, ctx: GuardrailContext): Promise<GuardrailVerdict> =>
    (await config.test(text, ctx))
      ? {
          action: "block",
          category: config.category ?? "custom",
          message: config.message,
          detail: config.name,
        }
      : allow;

  return config.stage === "output"
    ? { name: config.name, checkOutput: check }
    : { name: config.name, checkInput: check };
}

export interface DefaultGuardrailOptions {
  contentSafety?: ContentSafetyOptions | false;
  promptInjection?: PromptInjectionOptions | false;
  pii?: PiiRedactionOptions | false;
  length?: LengthLimitOptions | false;
  rate?: RateLimitOptions | false;
  topic?: TopicGateOptions | false;
  citations?: CitationCheckOptions | false;
}

/**
 * The recommended stack, in execution order. Cheap deterministic checks first,
 * then the grounding gate, then output verification.
 */
export function defaultGuardrails(options: DefaultGuardrailOptions = {}): Guardrail[] {
  const rails: Guardrail[] = [];
  if (options.length !== false) rails.push(lengthLimit(options.length ?? {}));
  if (options.rate !== false) rails.push(rateLimit(options.rate ?? {}));
  if (options.contentSafety !== false) rails.push(contentSafety(options.contentSafety ?? {}));
  if (options.promptInjection !== false) rails.push(promptInjection(options.promptInjection ?? {}));
  if (options.pii !== false) rails.push(piiRedaction(options.pii ?? {}));
  if (options.topic !== false) rails.push(topicGate(options.topic ?? {}));
  if (options.citations !== false) rails.push(citationCheck(options.citations ?? {}));
  return rails;
}
