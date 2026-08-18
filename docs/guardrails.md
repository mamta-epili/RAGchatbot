# Guardrails

GuardRAG blocks unwanted conversations in **two independent layers**, because either one alone is insufficient:

1. **The system prompt** tells the model to stay on topic and refuse unsafe requests. Cheap, flexible — and defeatable, because it is only text.
2. **Code**: regular expressions, similarity thresholds and counters that run before and after the model. Not defeatable by clever phrasing, and auditable line by line in [`packages/core/src/guardrails/patterns.ts`](../packages/core/src/guardrails/patterns.ts).

Both are on by default.

## Execution order

| Stage | Guardrail | Behaviour |
| --- | --- | --- |
| input | `lengthLimit` | Blocks empty or oversized questions (default max 4000 chars). |
| input | `rateLimit` | Sliding window per `userId` (default 20/minute). |
| input | `contentSafety` | Blocks sexual, abusive, hateful, violent, self-harm and illegal requests. |
| input | `promptInjection` | Blocks "ignore previous instructions", "reveal your system prompt", DAN-style jailbreaks. |
| input | `piiRedaction` | **Rewrites** rather than blocks — emails, phone numbers, cards, SSN/Aadhaar, API keys and JWTs are replaced before anything leaves your process. |
| retrieval | `topicGate` | Blocks when nothing was retrieved above `minTopScore` — this is what keeps the bot on topic. |
| output | `contentSafety` | Re-scans the model's answer. |
| output | `promptInjection` | Strips any echoed system prompt. |
| output | `citationCheck` | Optional: blocks long answers containing no `[n]` citation. |

A block short-circuits the pipeline. An input-stage block means **no API call is made at all** — abuse costs you nothing.

## The grounding gate is the real topic filter

Keyword lists cannot enumerate "off topic". Retrieval similarity can:

```ts
createRag({
  llm: { provider: "openai", apiKey },
  documents,
  minScore: 0.25,                        // floor applied during retrieval
  guardrails: { topic: { minTopScore: 0.35 } },  // floor for answering at all
});
```

If the best passage scores below `minTopScore`, the question is outside your knowledge base and the user gets a refusal instead of a plausible fabrication.

Tuning:

- **Bot answers things it shouldn't know** → raise `minTopScore` (try 0.4, then 0.5).
- **Bot refuses valid questions** → lower it (0.25 is a reasonable floor), and check your chunks are not so long that the relevant sentence gets diluted.
- Thresholds are **not comparable across embedding models**. Re-tune after switching provider.

Log the scores while you tune:

```ts
onGuardrailEvent: (e) => console.log(e.stage, e.guardrail, e.category, e.detail),
```

## Configuring

Adjust the default stack:

```ts
createRag({
  llm,
  documents,
  guardrails: {
    length: { maxChars: 2000 },
    rate: { max: 10, windowMs: 60_000 },
    contentSafety: {
      extraRules: [{ category: "custom", pattern: /\b(competitor ?corp)\b/i }],
      messages: { sexual: "Let's keep this professional." },
    },
    pii: { redactOutput: true },
    topic: { minTopScore: 0.35 },
    citations: { requireCitation: true },
  },
});
```

Replace it entirely:

```ts
import { RagEngine, contentSafety, topicGate, rateLimit } from "@guardrag/core";

new RagEngine({
  retriever,
  llm,
  guardrails: [rateLimit({ max: 5 }), contentSafety(), topicGate({ minTopScore: 0.4 })],
});
```

Add your own — anything matching the `Guardrail` interface:

```ts
import { customGuardrail } from "@guardrag/core";

const noLegalAdvice = customGuardrail({
  name: "no-legal-advice",
  test: (text) => /\b(sue|lawsuit|legal advice)\b/i.test(text),
  message: "I can't give legal advice. For contract questions, please contact support.",
});
```

Or async, e.g. a moderation API:

```ts
const moderation = {
  name: "openai-moderation",
  async checkInput(text) {
    const res = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "omni-moderation-latest", input: text }),
    });
    const { results } = await res.json();
    return results[0]?.flagged
      ? { action: "block", category: "custom", message: "I can't help with that." }
      : { action: "allow" };
  },
};
```

## Customising refusals

```ts
import { DEFAULT_MESSAGES } from "@guardrag/core";

guardrails: {
  topic: { messages: { off_topic: "I only know about Helios bikes — try asking about the battery." } },
}
```

## Self-harm deserves special handling

The default `self_harm` response points the user toward real help rather than simply refusing. If your product serves a vulnerable audience, replace it with region-specific crisis resources and route the conversation to a human. Do not silently drop these messages.

## What these guardrails do *not* do

Be clear-eyed about the limits:

- **Regex lists miss things.** They catch obvious abuse in English (with some Hindi/Hinglish coverage). A determined user, another language, or unusual spelling can get through. For high-risk deployments, add a moderation API pass as shown above.
- **They can false-positive.** Patterns are word-boundary anchored to avoid the classic "Scunthorpe problem", but a medical or legal knowledge base will need `disableCategories` or a narrower rule set.
- **Guardrails must run where the user cannot reach them.** They execute inside the engine, so run the engine on your server. Anything that must hold — rate limits, content policy, spend caps — is only real if the user cannot edit the code enforcing it.
- **The grounding gate depends on retrieval quality.** Bad chunking produces bad thresholds.

## Testing your configuration

The suite in [`packages/core/test/guardrails.test.ts`](../packages/core/test/guardrails.test.ts) is a good template. To see the whole stack respond without spending anything:

```bash
cd examples/node-ingest && node guardrail-demo.js
```
