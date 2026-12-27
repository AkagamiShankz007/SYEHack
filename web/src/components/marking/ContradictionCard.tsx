import { Card, HonestState } from '../kit/index.tsx';

export interface ContradictionItem {
  id: string;
  claimA: { chapter: string; lineId: string; quote: string };
  claimB: { chapter: string; lineId: string; quote: string };
  kind: 'negation' | 'numeric';
  confidence: number;
  explanation: string;
}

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
            gap: '12px',
          }}
        >
          {items.map((item) => (
            <li
              key={item.id}
              style={{
                border: '1px solid var(--kb-state-error)',
                background: 'var(--kb-state-error-bg)',
                borderRadius: 'var(--kb-radius)',
                padding: '12px',
              }}
            >
              <div
                className="kb-mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: 'var(--kb-text-mono)',
                  color: 'var(--kb-state-error)',
                  fontWeight: 600,
                }}
              >
                <span>{item.kind.toUpperCase()} CONFLICT</span>
                <span>p={item.confidence.toFixed(3)}</span>
              </div>
              <p style={{ margin: '6px 0 10px', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)' }}>
                {item.explanation}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <blockquote
                  style={{
                    margin: 0,
                    padding: '8px 10px',
                    borderRadius: 'var(--kb-radius-sm)',
                    background: 'var(--kb-bg-raised)',
                    fontFamily: 'var(--kb-font-serif)',
                    fontSize: 'var(--kb-text-quote)',
                    color: 'var(--kb-text-primary)',
                  }}
                >
                  <span className="kb-mono" style={{ display: 'block', fontSize: '10px', color: 'var(--kb-text-muted)', marginBottom: '2px' }}>
                    {item.claimA.chapter} · line {item.claimA.lineId.slice(0, 6)}
                  </span>
                  &ldquo;{item.claimA.quote}&rdquo;
                </blockquote>
                <blockquote
                  style={{
                    margin: 0,
                    padding: '8px 10px',
                    borderRadius: 'var(--kb-radius-sm)',
                    background: 'var(--kb-bg-raised)',
                    fontFamily: 'var(--kb-font-serif)',
                    fontSize: 'var(--kb-text-quote)',
                    color: 'var(--kb-text-primary)',
                  }}
                >
                  <span className="kb-mono" style={{ display: 'block', fontSize: '10px', color: 'var(--kb-text-muted)', marginBottom: '2px' }}>
                    {item.claimB.chapter} · line {item.claimB.lineId.slice(0, 6)}
                  </span>
                  &ldquo;{item.claimB.quote}&rdquo;
                </blockquote>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
