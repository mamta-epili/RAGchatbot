# @guardrag/embed

A `<rag-chat>` custom element that adds a grounded RAG chatbot to any website — no framework, no build step. Rendered in a shadow root, so host page CSS can't break it and its styles can't leak.

**It holds no API key.** The widget only talks to an endpoint you run, which owns the provider key and executes the pipeline. There is no attribute for a key, because anything in a web page is readable by every visitor.

**[▶ Live demo](https://mamta-epili.github.io/RAGchatbot/)** — no API key required.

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
| `endpoint` | **Required.** URL of your own endpoint that runs the pipeline. |
| `headers` | JSON object of extra request headers, e.g. a session token. |
| `title`, `subtitle`, `placeholder`, `greeting`, `disclaimer` | Copy. |
| `suggestions` | Starter questions, `|`-separated or a JSON array. |
| `theme` | `light`, `dark` or `auto`. |
| `show-sources` | `false` to hide the retrieved-passage panel. |
| `launcher` | Render as a floating bubble instead of an inline panel. |

## Programmatic use

```js
import { mountRagChat } from "@guardrag/embed";

const widget = mountRagChat("#support", { endpoint: "/api/rag", launcher: true });
widget.addEventListener("rag-answer", (e) => console.log(e.detail.retrieved));
widget.reset();
```

Emits `rag-answer` (detail: `AskResult`) and `rag-error`.

MIT licensed. Docs in the [repository](https://github.com/mamta-epili/RAGchatbot).
