import type { HintResult } from '../../../../packages/contracts/index.ts';
import { Button } from '../kit/index.tsx';

export interface HintOverlayProps {
  hint: HintResult | null;
  onDismiss?: () => void;
}

/**
 * <HintOverlay> (F22 / F23)
 * Teleprompter-style overlay displaying a visual cue image or 6-word Socratic whisper.
 * Always labels the auxiliary helper clearly so Sarvam remains the core stack.
 */
export function HintOverlay({ hint, onDismiss }: HintOverlayProps) {
  if (!hint || hint.kind === 'none') return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={hint.kind === 'image' ? 'Visual memory cue' : 'Whisper recall hint'}
      style={{
        marginTop: 'var(--kb-space-2)',
        padding: 'var(--kb-space-3)',
        borderRadius: 'var(--kb-radius)',
        border: '1px solid var(--kb-border)',
        background: 'var(--kb-paper-muted)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--kb-space-2)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 'var(--kb-space-2)',
        }}
      >
        <strong style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink)' }}>
          {hint.kind === 'image' ? 'Visual Cue' : 'Socratic Whisper'} · {hint.source}
          {hint.cached ? ' (cached)' : ''}
        </strong>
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
              maxWidth: '320px',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              display: 'block',
            }}
          />
          {hint.payload.caption || hint.payload.attribution ? (
            <figcaption style={{ marginTop: '0.25rem', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
              {hint.payload.caption}
              {hint.payload.attribution ? ` — ${hint.payload.attribution}` : ''}
            </figcaption>
          ) : null}
        </figure>
      ) : (
        <p style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink)' }}>
          {hint.payload.text}
        </p>
      )}

      <span style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-faint)' }}>
        Helper: {hint.auxiliaryModel} · {hint.budgetUsedMs} ms
      </span>
    </aside>
  );
}
