import { Card } from './kit/index.tsx';

export interface StackStepStatus {
  product: string;
  model: string;
  status: 'live' | 'fallback' | 'idle';
  requestId?: string;
  latencyMs?: number;
}

/**
 * Honest Sarvam Stack Strip (WP5).
 * Displays only server-reported product, model, request_id, and latency.
 */
export function StackStrip({ items }: { items: StackStepStatus[] }) {
  return (
    <Card title="Sarvam stack status">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {items.map((item) => (
          <div
            key={item.product}
            className="kb-mono"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              fontSize: 'var(--kb-text-mono)',
              padding: '6px 8px',
              borderRadius: 'var(--kb-radius-sm)',
              background: 'var(--kb-bg-raised)',
            }}
          >
            <span>
              <strong style={{ color: 'var(--kb-text-primary)' }}>{item.product}</strong>{' '}
              <span style={{ color: 'var(--kb-text-muted)' }}>{item.model}</span>
            </span>
            <span
              style={{
                color:
                  item.status === 'live'
                    ? 'var(--kb-accent-primary)'
                    : item.status === 'fallback'
                      ? 'var(--kb-recall-amber)'
                      : 'var(--kb-text-muted)',
              }}
            >
              {item.status}
              {item.latencyMs !== undefined ? ` · ${item.latencyMs}ms` : ''}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
