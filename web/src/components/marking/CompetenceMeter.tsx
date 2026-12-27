import { Card } from '../kit/index.tsx';

export interface CompetenceMeterProps {
  predictedPct: number | null;
  actualPct: number | null;
}

export function CompetenceMeter({ predictedPct, actualPct }: CompetenceMeterProps) {
  if (predictedPct === null || actualPct === null) {
    return (
      <Card title="Illusion-of-competence meter">
        <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
          Complete a recall check to compare your predicted confidence against measured recall.
        </p>
      </Card>
    );
  }

  const pred = Math.min(100, Math.max(0, Math.round(predictedPct)));
  const act = Math.min(100, Math.max(0, Math.round(actualPct)));
  const gap = pred - act;
  const gapLabel = gap > 0 ? `+${gap}%` : `${gap}%`;
  const caption =
    gap > 10
      ? `Overconfidence gap: ${gapLabel} (predicted higher than measured).`
      : gap < -10
        ? `Underconfidence gap: ${gapLabel} (recalled better than predicted).`
        : `Calibrated within ${Math.abs(gap)}% of measured recall.`;

  return (
    <Card title="Illusion-of-competence meter">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div aria-label={`Predicted recall: ${pred}%`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--kb-text-caption)', marginBottom: '4px' }}>
            <span style={{ color: 'var(--kb-text-secondary)' }}>Predicted</span>
            <strong className="kb-mono" style={{ color: 'var(--kb-state-offline)' }}>{pred}%</strong>
          </div>
          <div style={{ height: 10, background: 'var(--kb-bg-raised)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${pred}%`, height: '100%', background: 'var(--kb-state-offline)', borderRadius: 999 }} />
          </div>
        </div>

        <div aria-label={`Measured actual recall: ${act}%`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--kb-text-caption)', marginBottom: '4px' }}>
            <span style={{ color: 'var(--kb-text-secondary)' }}>Measured</span>
            <strong className="kb-mono" style={{ color: 'var(--kb-accent-primary)' }}>{act}%</strong>
          </div>
          <div style={{ height: 10, background: 'var(--kb-bg-raised)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${act}%`, height: '100%', background: 'var(--kb-accent-primary)', borderRadius: 999 }} />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: 'var(--kb-radius)',
            background: 'var(--kb-bg-raised)',
          }}
        >
          <strong className="kb-mono" style={{ fontSize: 'var(--kb-text-heading)', color: Math.abs(gap) > 10 ? 'var(--kb-recall-amber)' : 'var(--kb-accent-primary)' }}>
            {gapLabel}
          </strong>
          <span style={{ fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)' }}>{caption}</span>
        </div>
      </div>
    </Card>
  );
}
