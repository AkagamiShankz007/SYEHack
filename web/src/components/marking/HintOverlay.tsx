import type { HintResult } from '../../../../packages/contracts/index.ts';
import { Button } from '../kit/index.tsx';

export interface HintOverlayProps {
  hint: HintResult | null;
  onDismiss?: () => void;
}

export function HintOverlay({ hint, onDismiss }: HintOverlayProps) {
  if (!hint || hint.kind === 'none') return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={hint.kind === 'image' ? 'Visual memory cue' : 'Whisper recall hint'}
      style={{
        padding: '14px',
        borderRadius: 'var(--kb-radius-lg)',
        border: '1px solid var(--kb-state-offline)',
        background: 'var(--kb-bg-surface)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <span className="kb-mono" style={{ fontSize: 'var(--kb-text-mono)', fontWeight: 600, color: 'var(--kb-state-offline)' }}>
          {hint.kind === 'image' ? 'VISUAL CUE' : '6-WORD WHISPER'} · {hint.source}
          {hint.cached ? ' · cached' : ''}
        </span>
        {onDismiss ? (
          <Button variant="secondary" onClick={onDismiss} aria-label="Dismiss hint">
            Dismiss
          </Button>
        ) : null}
      </div>

      {hint.kind === 'image' && hint.payload.imageUrl ? (
        <figure style={{ margin: 0 }}>
          <img
            src={hint.payload.imageUrl}
            alt={hint.payload.caption ?? 'Visual memory hint'}
            style={{
              width: '100%',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border-subtle)',
              display: 'block',
            }}
          />
          {hint.payload.caption || hint.payload.attribution ? (
            <figcaption style={{ marginTop: '6px', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)' }}>
              {hint.payload.caption}
              {hint.payload.attribution ? ` — ${hint.payload.attribution}` : ''}
            </figcaption>
          ) : null}
        </figure>
      ) : (
        <p style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-quote)', color: 'var(--kb-text-primary)' }}>
          &ldquo;{hint.payload.text}&rdquo;
        </p>
      )}

      <span className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-text-muted)' }}>
        Auxiliary helper: {hint.auxiliaryModel} · {hint.budgetUsedMs} ms
      </span>
    </aside>
  );
}
