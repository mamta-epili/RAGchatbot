/**
 * GuardRAG live demo — runs entirely in your browser, with no API key.
 *
 * What is real here:
 *   - retrieval (TF-IDF over the knowledge base)
 *   - every guardrail: content safety, prompt injection, PII redaction,
 *     rate limiting, and the grounding gate that refuses off-topic questions
 *   - citation numbering and the source panel
 *
 * What is faked: generation. Instead of calling a model, `extractiveLLM` returns
 * the most relevant sentence from the retrieved passage. That keeps the demo
 * free, instant and impossible to abuse — and it is honest, because the answer
 * is visibly a quote rather than prose. Wire a real provider in on your server
 * and the same pipeline produces written answers.
 */
import {
  RagEngine,
  KeywordRetriever,
  chunkDocuments,
  isBrowser,
} from "./vendor/guardrag-core.js";
import { DOCUMENTS, PROBES } from "./knowledge-base.js";

/**
 * A "model" with no credential — which is why the browser guard permits it.
 * Picks the sentence from passage [1] with the most query-term overlap.
 */
const extractiveLLM = {
  name: "extractive",
  model: "no-model",
  async generate({ messages }) {
    const content = messages.at(-1)?.content ?? "";
    const question = (content.match(/Question:\s*(.+)$/m)?.[1] ?? "").toLowerCase();
    const passages = [...content.matchAll(/^\[(\d+)\](?:\s*\([^)]*\))?\s*(.+)$/gm)];
    if (!passages.length) return "I don't have that in the knowledge base.";

    const terms = new Set((question.match(/[a-z0-9]{3,}/g) ?? []));
    let best = null;
    for (const [, n, body] of passages.slice(0, 2)) {
      for (const sentence of body.split(/(?<=[.!?])\s+/)) {
        const words = new Set((sentence.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []));
        let overlap = 0;
        for (const t of terms) if (words.has(t)) overlap++;
        if (!best || overlap > best.overlap) best = { overlap, sentence, n };
      }
    }
    return best && best.overlap > 0
      ? `${best.sentence.trim()} [${best.n}]`
      : `${passages[0][2].split(/(?<=[.!?])\s+/)[0].trim()} [${passages[0][1]}]`;
  },
};

const events = [];

const engine = new RagEngine({
  retriever: new KeywordRetriever(chunkDocuments(DOCUMENTS)),
  llm: extractiveLLM,
  prompt: { topic: "the Helios e-bike documentation" },
  guardrailOptions: {
    rate: { max: 30, windowMs: 60_000 },
    topic: { minTopScore: 0.08 },
  },
  minScore: 0.05,
  onGuardrailEvent: (event) => events.push({ ...event, at: Date.now() }),
});

// ---------------------------------------------------------------- rendering
const $ = (sel) => document.querySelector(sel);
const log = $("#log");
const trace = $("#trace");
const form = $("#composer");
const input = $("#question");

const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function citations(text) {
  return escape(text).replace(/\[(\d+)\]/g, '<sup class="cite">$1</sup>');
}

function bubble(role, html, className = "") {
  const row = document.createElement("div");
  row.className = `row ${role} ${className}`;
  row.innerHTML = `<div class="bubble">${html}</div>`;
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return row;
}

function sources(retrieved) {
  if (!retrieved.length) return "";
  return `<details class="sources"><summary>${retrieved.length} passage${retrieved.length > 1 ? "s" : ""} retrieved</summary>${retrieved
    .map(
      (r) =>
        `<div class="src"><b>[${r.n}] ${escape(r.source)}</b> · ${(r.score * 100).toFixed(0)}% match<br>${escape(r.text)}</div>`,
    )
    .join("")}</details>`;
}

function renderTrace(result) {
  const rows = [];
  const stage = (name, verdict, detail) =>
    rows.push(
      `<tr class="${verdict}"><td>${name}</td><td class="v">${verdict === "pass" ? "✓ pass" : verdict === "block" ? "✕ blocked" : "✎ rewritten"}</td><td class="d">${escape(detail ?? "")}</td></tr>`,
    );

  const byRail = new Map(result.events.map((e) => [e.guardrail, e]));
  for (const name of ["length-limit", "rate-limit", "content-safety", "prompt-injection", "pii-redaction"]) {
    const e = byRail.get(name);
    stage(name, e ? (e.action === "block" ? "block" : "rewrite") : "pass", e?.detail);
  }
  const gate = byRail.get("topic-gate");
  stage("retrieval", "pass", `${result.retrieved.length} passages, top score ${result.retrieved[0]?.score ?? 0}`);
  stage("topic-gate (grounding)", gate ? "block" : "pass", gate?.detail);
  stage(
    "generation",
    result.blocked ? "block" : "pass",
    result.blocked ? "never called — blocked upstream" : `${result.timings?.generation ?? 0}ms`,
  );

  trace.innerHTML = `<table>${rows.join("")}</table>
    <p class="note">${
      result.blocked
        ? "The pipeline stopped before generation. With a real provider, <b>no API call would have been made</b> — abuse and off-topic traffic cost nothing."
        : "Answered from the retrieved passages, with a citation pointing at the source."
    }</p>`;
}

async function ask(question) {
  const q = question.trim();
  if (!q) return;
  bubble("user", escape(q));
  const pending = bubble("bot", '<span class="dots"><i></i><i></i><i></i></span>');

  try {
    const result = await engine.ask({ question: q, userId: "demo-visitor" });
    const redacted = result.events.find((e) => e.guardrail === "pii-redaction");
    pending.remove();
    bubble(
      "bot",
      citations(result.answer) +
        (redacted ? `<div class="flag">✎ ${escape(redacted.detail)} before anything left the page</div>` : "") +
        (result.blocked ? "" : sources(result.retrieved)),
      result.blocked ? "blocked" : "",
    );
    renderTrace(result);
  } catch (error) {
    pending.remove();
    bubble("bot", `Something went wrong: ${escape(error.message)}`, "blocked");
  }
}

// probe buttons
$("#probes").innerHTML = PROBES.map(
  (p) =>
    `<button class="probe ${p.kind}" data-q="${escape(p.label)}">${escape(p.label)}${
      p.why ? `<span class="why">${escape(p.why)}</span>` : ""
    }</button>`,
).join("");

$("#probes").addEventListener("click", (e) => {
  const button = e.target.closest("[data-q]");
  if (button) ask(button.dataset.q);
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = input.value;
  input.value = "";
  ask(q);
});

// Prove the claim in the page itself, rather than only asserting it.
$("#env").textContent = isBrowser()
  ? "isBrowser() === true — and no provider key exists on this page"
  : "not a browser";

bubble(
  "bot",
  "Ask me about the Helios e-bike, or try one of the buttons above — including the ones designed to be refused.",
);
