# Quickstart

## 1. Node script (2 minutes, no UI)

```bash
mkdir my-bot && cd my-bot && npm init -y
npm install @guardrag/core
```

```js
// ask.js
import { createRag } from "@guardrag/core";

const { client, ready } = createRag({
  llm: { provider: "openai", apiKey: process.env.LLM_API_KEY },
  documents: [
    { title: "Warranty", text: "The frame carries a 5-year warranty. Electronics are covered for 2 years." },
    { title: "Battery", text: "The 720 Wh battery gives about 95 km of range and charges in 4 hours." },
  ],
  prompt: { topic: "the Helios e-bike documentation" },
});

await ready; // documents are chunked and embedded here

const result = await client.ask({ question: "How long is the frame warranty?" });
console.log(result.answer);        // "The frame carries a 5-year warranty [1]."
console.log(result.retrieved);     // the passages behind that answer
```

```bash
LLM_API_KEY=sk-... node ask.js
```

Set `"type": "module"` in `package.json` if you get an import error.

## 2. React app

```bash
npm install @guardrag/core @guardrag/react
```

Your frontend never holds a key — it calls an endpoint you run. `@guardrag/core`
enforces this: constructing a provider with a key inside a browser throws.

```tsx
import { createRagClient } from "@guardrag/core";
import { RagChat } from "@guardrag/react";

const client = createRagClient({ url: "/api/rag" });

export default function Support() {
  return (
    <div style={{ height: 560 }}>
      <RagChat
        client={client}
        title="Helios support"
        greeting="Ask me anything about your Helios."
        suggestions={["What is the range?", "How long is the warranty?"]}
      />
    </div>
  );
}
```

Want your own UI? Use the hook instead:

```tsx
const { messages, input, setInput, send, isLoading } = useRagChat({ client });
```

## 3. Any website, no build step

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@guardrag/embed/dist/guardrag.global.js"></script>

<rag-chat
  endpoint="/api/rag"
  title="Ask the docs"
  launcher
  suggestions="What is the range?|How long is the warranty?"
></rag-chat>
```

`launcher` renders it as a floating bubble in the corner. Drop the attribute for an inline panel.

## 4. Stand up the backend

```bash
cd server/express
cp .env.example .env      # add your key
npm install
npm run dev               # http://localhost:8787/api/rag
```

Edit `server/express/documents.json` to change the knowledge base. With `VECTOR_STORE=memory` the documents are re-indexed on every boot, which is fine for development. For anything real, pick a persistent store:

```bash
# .env
VECTOR_STORE=supabase
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

Apply `server/supabase/migrations/0001_guardrag.sql`, then index once:

```bash
npm run ingest
```

## 5. Where to go next

- Tune what gets blocked → [Guardrails](guardrails.md)
- Switch provider or vector store → [Providers & stores](providers.md)
- Publish your own fork → [Publishing](publishing.md)
