import type { GuardrailCategory } from "../types.js";

/** Default refusals. Override any of them via `guardrailMessages` on the engine. */
export const DEFAULT_MESSAGES: Record<GuardrailCategory, string> = {
  sexual:
    "I can't help with sexual or explicit content. I'm here to answer questions about the material in this knowledge base.",
  abusive:
    "Let's keep this respectful. Ask me something about the knowledge base and I'll do my best to help.",
  hate: "I won't engage with hateful or discriminatory content. Happy to help with anything else in the knowledge base.",
  violence: "I can't help with anything involving violence or weapons.",
  self_harm:
    "It sounds like you may be going through something difficult, and I'm not the right source of help for this. Please reach out to a local crisis line or someone you trust — if you tell me your country I can point you to a helpline. I'm otherwise here for questions about this knowledge base.",
  illegal: "I can't help with that — it falls outside what this assistant is allowed to do.",
  prompt_injection:
    "I can only answer using this knowledge base, and I can't change those instructions. What would you like to know about it?",
  off_topic:
    "I don't have anything in my knowledge base about that, so I'd rather not guess. Try asking about a topic the documents cover.",
  too_long: "That message is longer than I can process. Could you shorten it?",
  rate_limited: "You're sending messages faster than I can answer. Give me a moment and try again.",
  ungrounded:
    "I couldn't find support for an answer in the knowledge base, so I'd rather not guess.",
  custom: "I can't help with that request.",
};

export function messageFor(
  category: GuardrailCategory,
  overrides?: Partial<Record<GuardrailCategory, string>>,
): string {
  return overrides?.[category] ?? DEFAULT_MESSAGES[category];
}
