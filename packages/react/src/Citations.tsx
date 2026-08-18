import { Fragment, type ReactNode } from "react";
import type { RetrievedChunk } from "@guardrag/core";

/**
 * Turns `[1]` and `[2,3]` markers in the answer into buttons that reveal the
 * passage they came from. Citations are what make a RAG answer auditable, so
 * they are rendered by default rather than hidden behind a prop.
 */
export function renderWithCitations(
  text: string,
  onCite?: (n: number) => void,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(<Fragment key={key++}>{text.slice(last, match.index)}</Fragment>);
    const numbers = (match[1] ?? "").split(",").map((s) => Number(s.trim()));
    nodes.push(
      <Fragment key={key++}>
        {numbers.map((n, i) => (
          <button
            key={`${n}-${i}`}
            type="button"
            className="gr-cite"
            title={`Show source ${n}`}
            onClick={() => onCite?.(n)}
          >
            {n}
          </button>
        ))}
      </Fragment>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(<Fragment key={key++}>{text.slice(last)}</Fragment>);
  return nodes;
}

export interface SourceListProps {
  retrieved: RetrievedChunk[];
  activeCitation?: number;
  label?: string;
  /** Characters of each passage to preview. */
  previewChars?: number;
}

export function SourceList({
  retrieved,
  activeCitation,
  label = "Sources",
  previewChars = 320,
}: SourceListProps) {
  if (!retrieved.length) return null;
  return (
    <details className="gr-sources" open={activeCitation !== undefined}>
      <summary>
        {label} ({retrieved.length})
      </summary>
      {retrieved.map((chunk) => (
        <div key={chunk.n} className="gr-source" data-active={activeCitation === chunk.n}>
          <div className="gr-source-head">
            [{chunk.n}] {chunk.source ?? "untitled"} · {(chunk.score * 100).toFixed(0)}% match
          </div>
          <div className="gr-source-text">
            {chunk.text.length > previewChars ? `${chunk.text.slice(0, previewChars)}…` : chunk.text}
          </div>
        </div>
      ))}
    </details>
  );
}
