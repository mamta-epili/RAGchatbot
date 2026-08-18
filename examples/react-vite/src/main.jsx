import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createRag, createRagClient } from "@guardrag/core";
import { RagChat } from "@guardrag/react";
import { DOCUMENTS } from "./documents.js";

const ENDPOINT = import.meta.env.VITE_RAG_ENDPOINT;
const ENV_PROVIDER = import.meta.env.VITE_LLM_PROVIDER;
const ENV_KEY = import.meta.env.VITE_LLM_API_KEY;

function App() {
  const [key, setKey] = useState(ENV_KEY ?? "");
  const [started, setStarted] = useState(Boolean(ENDPOINT));

  // Mode A (recommended): talk to your own backend — no keys in the browser.
  // Mode B (demo): run the whole pipeline client-side with a pasted key.
  const client = useMemo(() => {
    if (ENDPOINT) return createRagClient({ url: ENDPOINT });
    if (!started || !key) return null;
    const { client } = createRag({
      llm: { provider: ENV_PROVIDER ?? "openai", apiKey: key, allowBrowser: true },
      documents: DOCUMENTS,
      prompt: { topic: "the Helios e-bike product documentation" },
      guardrails: { topic: { minTopScore: 0.25 } },
      onGuardrailEvent: (e) => console.info("[guardrail]", e),
    });
    return client;
  }, [key, started]);

  return (
    <main style={{ maxWidth: 760, margin: "40px auto", padding: "0 16px", fontFamily: "system-ui" }}>
      <h1 style={{ marginBottom: 4 }}>GuardRAG</h1>
      <p style={{ color: "#6b7280", marginTop: 0 }}>
        {ENDPOINT
          ? `Backend mode — calling ${ENDPOINT}`
          : "Browser-direct mode — your key stays in this tab and is sent only to the provider."}
      </p>

      {!client ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setStarted(true);
          }}
          style={{ display: "flex", gap: 8, margin: "24px 0" }}
        >
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="OpenAI API key (sk-...)"
            style={{ flex: 1, padding: 10, borderRadius: 8, border: "1px solid #e5e7eb" }}
          />
          <button type="submit" style={{ padding: "10px 18px", borderRadius: 8 }}>
            Start
          </button>
        </form>
      ) : (
        <div style={{ height: 560, marginTop: 24 }}>
          <RagChat
            client={client}
            title="Helios support"
            subtitle="Answers come only from the Helios documentation"
            greeting="Hi! Ask me anything about the Helios e-bike."
            suggestions={["What is the range?", "How long is the warranty?", "How fast is the EU model?"]}
            disclaimer="Grounded in 4 documents · answers cite their sources"
          />
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
