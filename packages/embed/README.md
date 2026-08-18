# @guardrag/embed

A `<rag-chat>` custom element that adds a grounded RAG chatbot to any website — no framework, no build step. Rendered in a shadow root, so host page CSS can't break it and its styles can't leak.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@guardrag/embed/dist/guardrag.global.js"></script>

<rag-chat
  endpoint="/api/rag"
  title="Ask the docs"
  greeting="Hi! What can I help you find?"
  suggestions="What is the range?|How long is the warranty?"
  launcher
></rag-chat>
```

`launcher` renders a floating bubble in the corner; omit it for an inline panel (size it with CSS on the element).

## Attributes

| Attribute | Purpose |
| --- | --- |
| `endpoint` | Your backend URL. **Preferred** — keys stay on your server. |
| `headers` | JSON object of extra request headers, e.g. auth. |
| `provider` / `api-key` / `model` / `base-url` | Browser-direct mode. Demos only: the key is visible to visitors. |
| `documents` / `documents-url` | Knowledge base for browser-direct mode (inline JSON, or a URL returning `SourceDocument[]`). |
| `title`, `subtitle`, `placeholder`, `greeting`, `disclaimer` | Copy. |
| `suggestions` | Starter questions, `|`-separated or a JSON array. |
| `theme` | `light`, `dark` or `auto`. |
| `show-sources` | `false` to hide the retrieved-passage panel. |
| `topic` | What the bot is allowed to discuss (browser-direct mode). |

## Programmatic use

```js
import { mountRagChat } from "@guardrag/embed";

const widget = mountRagChat("#support", { endpoint: "/api/rag", launcher: true });
widget.addEventListener("rag-answer", (e) => console.log(e.detail.retrieved));
widget.reset();
```

Emits `rag-answer` (detail: `AskResult`) and `rag-error`.

MIT licensed. Docs in the [repository](https://github.com/mamta-epili/RAGchatbot).
