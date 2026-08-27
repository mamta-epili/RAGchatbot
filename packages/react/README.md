# @guardrag/react

React UI for [`@guardrag/core`](https://www.npmjs.com/package/@guardrag/core): a chat panel with citation chips, source previews, streaming, and guardrail-aware message styling.

**[▶ Live demo](https://mamta-epili.github.io/RAGchatbot/)** — no API key required.

```bash
npm install @guardrag/core @guardrag/react
```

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
        theme="auto"
      />
    </div>
  );
}
```

`client` here is an HTTP client pointed at your own endpoint — this package never touches a provider key, so nothing secret ends up in your frontend bundle.

Styles are injected automatically — no CSS import, no Tailwind requirement. Theme with CSS variables:

```tsx
<RagChat client={client} cssVars={{ "--gr-accent": "#16a34a", "--gr-radius": "8px" }} />
```

## Headless

Want your own markup? Take the state and skip the UI:

```tsx
const { messages, input, setInput, send, stop, reset, isLoading, error } = useRagChat({ client });
```

`renderWithCitations(text, onCite)` and `<SourceList retrieved={...} />` are exported if you want the citation rendering without the panel.

## Props

`client` (required), `title`, `subtitle`, `placeholder`, `greeting`, `suggestions`, `theme` (`light | dark | auto`), `showSources`, `disclaimer`, `cssVars`, `className`, `style`, `userId`, `stream`, `historyLimit`, `onResult`, `onError`.

Requires React 18+. MIT licensed. Docs in the [repository](https://github.com/mamta-epili/RAGchatbot).
