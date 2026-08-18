/**
 * Smallest possible end-to-end script: index a few documents, ask a question.
 *
 *   LLM_API_KEY=sk-... node ask.js "What is the range?"
 */
import { createRag } from "@guardrag/core";

const apiKey = process.env.LLM_API_KEY;
if (!apiKey) {
  console.error("Set LLM_API_KEY first (OpenAI by default).");
  process.exit(1);
}

const documents = [
  {
    title: "Battery & Range",
    text: "The Helios uses a 720 Wh removable battery. Expected range is about 95 km on a single charge. A full charge takes roughly 4 hours.",
  },
  {
    title: "Warranty",
    text: "Every Helios includes a 2-year comprehensive warranty. The frame carries a 5-year warranty.",
  },
];

const { client, ready } = createRag({
  llm: { provider: process.env.LLM_PROVIDER ?? "openai", apiKey },
  documents,
  prompt: { topic: "the Helios e-bike documentation" },
});

await ready;

const question = process.argv.slice(2).join(" ") || "What is the battery range?";
const result = await client.ask({ question });

console.log(`\nQ: ${question}`);
console.log(`A: ${result.answer}\n`);

if (result.blocked) {
  console.log(`(blocked by ${result.blockedBy?.guardrail} — ${result.blockedBy?.category})`);
} else {
  for (const chunk of result.retrieved) {
    console.log(`  [${chunk.n}] ${chunk.source} · ${(chunk.score * 100).toFixed(0)}% match`);
  }
}
console.log(`\nretrieval ${result.timings?.retrieval}ms · generation ${result.timings?.generation}ms`);
