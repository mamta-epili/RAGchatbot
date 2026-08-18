/** Widget CSS, injected into the shadow root (see packages/react/src/styles.ts). */
export const WIDGET_CSS = `
.gr-root {
  --gr-bg: #ffffff;
  --gr-fg: #12141a;
  --gr-muted: #6b7280;
  --gr-border: #e5e7eb;
  --gr-accent: #2563eb;
  --gr-accent-fg: #ffffff;
  --gr-user-bg: #2563eb;
  --gr-user-fg: #ffffff;
  --gr-bot-bg: #f4f5f7;
  --gr-bot-fg: #12141a;
  --gr-blocked-bg: #fff7ed;
  --gr-blocked-fg: #9a3412;
  --gr-radius: 14px;
  --gr-font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;

  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 320px;
  background: var(--gr-bg);
  color: var(--gr-fg);
  font-family: var(--gr-font);
  font-size: 15px;
  line-height: 1.55;
  border: 1px solid var(--gr-border);
  border-radius: var(--gr-radius);
  overflow: hidden;
  box-sizing: border-box;
}
.gr-root *, .gr-root *::before, .gr-root *::after { box-sizing: inherit; }
.gr-root[data-theme="dark"] {
  --gr-bg: #0f1115;
  --gr-fg: #e8eaed;
  --gr-muted: #9aa0a6;
  --gr-border: #262a33;
  --gr-bot-bg: #1a1d24;
  --gr-bot-fg: #e8eaed;
  --gr-blocked-bg: #2a1e12;
  --gr-blocked-fg: #fdba74;
}

.gr-header {
  display: flex; align-items: center; gap: 10px;
  padding: 12px 16px; border-bottom: 1px solid var(--gr-border);
}
.gr-title { font-weight: 600; font-size: 14px; }
.gr-subtitle { color: var(--gr-muted); font-size: 12px; }
.gr-header-spacer { flex: 1; }
.gr-reset {
  background: none; border: 1px solid var(--gr-border); color: var(--gr-muted);
  border-radius: 8px; padding: 4px 10px; font-size: 12px; cursor: pointer; font-family: inherit;
}
.gr-reset:hover { color: var(--gr-fg); }

.gr-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.gr-row { display: flex; }
.gr-row[data-role="user"] { justify-content: flex-end; }
.gr-bubble {
  max-width: min(78%, 620px);
  padding: 10px 14px; border-radius: 14px;
  white-space: pre-wrap; word-wrap: break-word; overflow-wrap: anywhere;
}
.gr-row[data-role="user"] .gr-bubble { background: var(--gr-user-bg); color: var(--gr-user-fg); border-bottom-right-radius: 4px; }
.gr-row[data-role="assistant"] .gr-bubble { background: var(--gr-bot-bg); color: var(--gr-bot-fg); border-bottom-left-radius: 4px; }
.gr-row[data-blocked="true"] .gr-bubble { background: var(--gr-blocked-bg); color: var(--gr-blocked-fg); }

.gr-cite {
  background: var(--gr-accent); color: var(--gr-accent-fg);
  border: none; border-radius: 5px; cursor: pointer;
  font: inherit; font-size: 11px; font-weight: 600;
  padding: 0 5px; margin: 0 1px; vertical-align: baseline; line-height: 1.5;
}
.gr-sources { margin-top: 10px; }
.gr-sources summary { cursor: pointer; color: var(--gr-muted); font-size: 12px; }
.gr-source { margin-top: 8px; font-size: 13px; border-left: 3px solid var(--gr-border); padding-left: 10px; }
.gr-source[data-active="true"] { border-left-color: var(--gr-accent); }
.gr-source-head { color: var(--gr-muted); font-size: 11px; margin-bottom: 2px; }
.gr-source-text { color: var(--gr-fg); opacity: .85; }

.gr-typing { display: inline-flex; gap: 4px; align-items: center; height: 20px; }
.gr-typing span { width: 6px; height: 6px; border-radius: 50%; background: var(--gr-muted); animation: gr-blink 1.2s infinite; }
.gr-typing span:nth-child(2) { animation-delay: .2s; }
.gr-typing span:nth-child(3) { animation-delay: .4s; }
@keyframes gr-blink { 0%,60%,100% { opacity: .25 } 30% { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .gr-typing span { animation: none; opacity: .5 } }

.gr-suggestions { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 12px; }
.gr-suggestion {
  background: none; border: 1px solid var(--gr-border); color: var(--gr-muted);
  border-radius: 999px; padding: 6px 12px; font-size: 13px; cursor: pointer; font-family: inherit;
}
.gr-suggestion:hover { color: var(--gr-fg); border-color: var(--gr-accent); }

.gr-form { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--gr-border); }
.gr-input {
  flex: 1; resize: none; font: inherit; color: var(--gr-fg); background: var(--gr-bg);
  border: 1px solid var(--gr-border); border-radius: 10px; padding: 10px 12px;
  max-height: 140px; min-height: 42px;
}
.gr-input:focus { outline: 2px solid var(--gr-accent); outline-offset: -1px; }
.gr-send {
  background: var(--gr-accent); color: var(--gr-accent-fg); border: none;
  border-radius: 10px; padding: 0 18px; font: inherit; font-weight: 600; cursor: pointer;
}
.gr-send:disabled { opacity: .5; cursor: not-allowed; }
.gr-error { color: #b91c1c; font-size: 12px; padding: 0 16px 10px; }
.gr-footer { color: var(--gr-muted); font-size: 11px; text-align: center; padding: 0 12px 10px; }

.gr-launcher-wrap {
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483000;
  display: flex; flex-direction: column; align-items: flex-end; gap: 12px;
}
.gr-launcher-wrap .gr-root {
  width: min(400px, calc(100vw - 40px)); height: min(560px, calc(100vh - 120px));
  box-shadow: 0 12px 40px rgba(0,0,0,.18);
}
.gr-launcher {
  width: 56px; height: 56px; border-radius: 50%; border: none; cursor: pointer;
  background: var(--gr-launcher-bg, #2563eb); color: #fff; font-size: 22px;
  box-shadow: 0 8px 24px rgba(0,0,0,.22);
}
:host { display: block; }
`;
