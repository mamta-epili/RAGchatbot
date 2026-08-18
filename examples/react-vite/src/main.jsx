import React from "react";
import { createRoot } from "react-dom/client";
import { createRagClient } from "@guardrag/core";
import { RagChat } from "@guardrag/react";

/**
 * The browser never holds an API key. It calls an endpoint you run, which owns
 * the key and executes the pipeline — see `server/express` in this repository.
 *
 * Start the server keylessly with:
 *   cd server/express && LLM_PROVIDER=stub RETRIEVAL=keyword npm start
 */
const ENDPOINT = import.meta.env.VITE_RAG_ENDPOINT ?? "http://localhost:8787/api/rag";

const client = createRagClient({ url: ENDPOINT });

function App() {
  return (
    <main style={{ maxWidth: 760, margin: "40px auto", padding: "0 16px", fontFamily: "system-ui" }}>
      <h1 style={{ marginBottom: 4 }}>GuardRAG</h1>
      <p style={{ color: "#6b7280", marginTop: 0 }}>
        Calling <code>{ENDPOINT}</code> — no API key exists in this page.
      </p>

      <div style={{ height: 560, marginTop: 24 }}>
        <RagChat
          client={client}
          title="Helios support"
          subtitle="Answers come only from the Helios documentation"
          greeting="Hi! Ask me anything about the Helios e-bike."
          suggestions={["What is the range?", "How long is the warranty?", "How fast is the EU model?"]}
          disclaimer="Every answer cites the passage it came from."
        />
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
