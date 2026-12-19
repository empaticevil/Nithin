import type { ReactNode } from 'react';
import type { Finding } from '../../shared/types';

interface OriginalHighlightedProps {
  text: string;
  findings: Finding[];
  activeFindingId: string | null;
}

/**
 * Safely renders highlighted source quotes using React JSX nodes (no HTML injection).
 */
export function OriginalHighlighted({ text, findings, activeFindingId }: OriginalHighlightedProps) {
  const positioned = findings
    .filter((f) => f.start !== null && f.end !== null && f.end > f.start)
    .sort((a, b) => (a.start as number) - (b.start as number));

  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (const f of positioned) {
    const start = Math.max(0, f.start as number);
    const end = Math.min(text.length, f.end as number);
    if (start < cursor || end <= start) continue;

    if (start > cursor) {
      nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor, start)}</span>);
    }

    const isActive = activeFindingId === f.id;
    nodes.push(
      <mark
        key={f.id}
        id={`m-${f.id}`}
        className={`${f.label}${isActive ? ' active' : ''}`}
      >
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }

  if (cursor < text.length) {
    nodes.push(<span key={`t-end-${cursor}`}>{text.slice(cursor)}</span>);
  }

  return (
    <div id="orig" aria-label="Original request with evidence highlights">
      {nodes}
    </div>
  );
}
