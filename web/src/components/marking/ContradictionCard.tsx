import { Card, HonestState } from '../kit/index.tsx';

export interface ContradictionItem {
  id: string;
  claimA: { chapter: string; lineId: string; quote: string };
  claimB: { chapter: string; lineId: string; quote: string };
  kind: 'negation' | 'numeric';
  confidence: number;
  explanation: string;
}

/**
 * <ContradictionCard> (F24)
 * Shows cross-chapter claim conflicts backed by verbatim quotes from both chapters.
 */
export function ContradictionCard({ items }: { items: ContradictionItem[] }) {
  return (
    <Card title="Cross-chapter contradictions">
      {items.length === 0 ? (
        <HonestState status="empty" message="No cross-chapter contradictions detected in this book." />
      ) : (
        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--kb-space-3)',
          }}
        >
          {items.map((item) => (
            <li
              key={item.id}
              style={{
                border: '1px solid var(--kb-amber)',
                background: 'var(--kb-amber-bg)',
                borderRadius: 'var(--kb-radius)',
                padding: 'var(--kb-space-3)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 'var(--kb-space-2)',
                  fontSize: 'var(--kb-text-xs)',
                  color: 'var(--kb-amber)',
                  fontWeight: 600,
                }}
              >
                <span>{item.kind.toUpperCase()} CONFLICT</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>p={item.confidence.toFixed(3)}</span>
              </div>
              <p style={{ margin: '0.25rem 0 0.5rem', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
                {item.explanation}
              </p>
              <blockquote style={{ margin: '0 0 0.4rem', fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-sm)' }}>
                <strong>{item.claimA.chapter}:</strong> &ldquo;{item.claimA.quote}&rdquo;
              </blockquote>
              <blockquote style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-sm)' }}>
                <strong>{item.claimB.chapter}:</strong> &ldquo;{item.claimB.quote}&rdquo;
              </blockquote>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
