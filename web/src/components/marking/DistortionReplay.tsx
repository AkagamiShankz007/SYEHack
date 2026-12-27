import { Card } from '../kit/index.tsx';

export interface DistortionReplayProps {
  category: 'accurate' | 'omission' | 'digit_drift' | 'polarity_flip' | 'substitution' | 'fabrication';
  confidence: number;
  explanation: string;
  youSaid: string;
  bookSays: string;
  audioSliceUrl?: string;
}

const LABELS: Record<DistortionReplayProps['category'], string> = {
  accurate: 'Accurate',
  omission: 'Omission',
  digit_drift: 'Digit / Quote Drift',
  polarity_flip: 'Polarity Flip',
  substitution: 'Substitution',
  fabrication: 'Fabrication',
};

/**
 * <DistortionReplay> (F19)
 * "You said / Book says" comparison card with distortion taxonomy label and optional audio slice.
 */
export function DistortionReplay({
  category,
  confidence,
  explanation,
  youSaid,
  bookSays,
  audioSliceUrl,
}: DistortionReplayProps) {
  const isClean = category === 'accurate';
  return (
    <Card title={`Recall replay — ${LABELS[category]}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
        <span
          className="kb-badge"
          style={{
            background: isClean ? 'var(--kb-success-bg)' : 'var(--kb-amber-bg)',
            color: isClean ? 'var(--kb-success)' : 'var(--kb-amber)',
          }}
        >
          {category}
        </span>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>p={confidence.toFixed(3)}</span>
      </div>
      <p style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', margin: '0.5rem 0' }}>
        {explanation}
      </p>
      <div style={{ display: 'grid', gap: 'var(--kb-space-2)' }}>
        <div style={{ padding: 'var(--kb-space-2)', background: 'var(--kb-paper-muted)', borderRadius: 'var(--kb-radius)' }}>
          <strong style={{ fontSize: 'var(--kb-text-xs)' }}>You said</strong>
          <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--kb-text-sm)' }}>{youSaid || '—'}</p>
        </div>
        <div style={{ padding: 'var(--kb-space-2)', border: '1px solid var(--kb-border)', borderRadius: 'var(--kb-radius)' }}>
          <strong style={{ fontSize: 'var(--kb-text-xs)' }}>Book says</strong>
          <p style={{ margin: '0.25rem 0 0', fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-sm)' }}>
            &ldquo;{bookSays}&rdquo;
          </p>
        </div>
      </div>
      {audioSliceUrl ? (
        <audio controls src={audioSliceUrl} style={{ width: '100%', marginTop: 'var(--kb-space-2)' }} aria-label="Replay spoken recall slice" />
      ) : null}
    </Card>
  );
}
