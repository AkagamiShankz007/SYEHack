import { Card } from '../kit/index.tsx';

export interface CompetenceMeterProps {
  predictedPct: number; // 0..100 reader confidence before recall
  actualPct: number;    // 0..100 measured recall accuracy
}

/**
 * <CompetenceMeter> (F21)
 * Illusion-of-competence meter comparing predicted vs actual recall accuracy.
 * Mounted on Arjun's Habit home screen.
 */
export function CompetenceMeter({ predictedPct, actualPct }: CompetenceMeterProps) {
  const pred = Math.min(100, Math.max(0, Math.round(predictedPct)));
  const act = Math.min(100, Math.max(0, Math.round(actualPct)));
  const gap = pred - act;
  const caption =
    gap > 10
      ? `Overconfidence gap: +${gap}% (predicted higher than measured).`
      : gap < -10
        ? `Underconfidence gap: ${gap}% (recalled better than predicted).`
        : `Calibrated within ${Math.abs(gap)}% of actual recall.`;

  return (
    <Card title="Illusion-of-competence meter">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-2)' }}>
        <div aria-label={`Predicted recall: ${pred}%`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--kb-text-xs)' }}>
            <span>Predicted</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{pred}%</strong>
          </div>
          <div style={{ height: 8, background: 'var(--kb-paper-muted)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${pred}%`, height: '100%', background: 'var(--kb-amber)' }} />
          </div>
        </div>
        <div aria-label={`Actual recall: ${act}%`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--kb-text-xs)' }}>
            <span>Measured actual</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{act}%</strong>
          </div>
          <div style={{ height: 8, background: 'var(--kb-paper-muted)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${act}%`, height: '100%', background: 'var(--kb-ink)' }} />
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>{caption}</p>
      </div>
    </Card>
  );
}
