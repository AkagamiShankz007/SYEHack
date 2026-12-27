import { Card } from './kit/index.tsx';

export interface HeatmapSegment {
  word: string;
  gapBeforeMs: number;
  isLongPause: boolean;
  isFiller: boolean;
  intensity: number;
}

export interface HesitationHeatmapProps {
  pauseRatio: number;
  fillerRate: number;
  dropRate: number;
  hesit: number;
  segments: HeatmapSegment[];
}

/**
 * F16 — Calm paper-and-ink acoustic hesitation heatmap painted from raw Saaras v4 word timings.
 */
export function HesitationHeatmap({
  pauseRatio,
  fillerRate,
  dropRate,
  hesit,
  segments,
}: HesitationHeatmapProps) {
  return (
    <Card title="Acoustic hesitation heatmap (F16)">
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          flexWrap: 'wrap',
          fontSize: 'var(--kb-text-xs)',
          color: 'var(--kb-ink-muted)',
          marginBottom: '0.75rem',
        }}
      >
        <span>pause&gt;350ms: <strong>{Math.round(pauseRatio * 100)}%</strong></span>
        <span>fillers: <strong>{Math.round(fillerRate * 100)}%</strong></span>
        <span>drop-rate: <strong>{Math.round(dropRate * 100)}%</strong></span>
        <span>hesit: <strong>{hesit.toFixed(2)}</strong></span>
      </div>

      {segments.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Speak a recall clip to paint pause and filler timing segments.
        </p>
      ) : (
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}
          aria-label="Word hesitation segments"
        >
          {segments.map((seg, idx) => {
            const bg = seg.isFiller
              ? 'rgba(180, 83, 9, 0.24)'
              : seg.isLongPause
                ? `rgba(120, 53, 15, ${0.14 + Math.min(0.45, seg.intensity * 0.4)})`
                : 'rgba(0, 0, 0, 0.04)';
            return (
              <span
                key={`${seg.word}-${idx}`}
                title={`gap: ${seg.gapBeforeMs} ms${seg.isFiller ? ' (filler)' : ''}`}
                style={{
                  padding: '0.2rem 0.4rem',
                  borderRadius: '4px',
                  background: bg,
                  fontSize: 'var(--kb-text-sm)',
                  border: seg.isLongPause ? '1px solid rgba(120, 53, 15, 0.35)' : '1px solid transparent',
                }}
              >
                {seg.word}
              </span>
            );
          })}
        </div>
      )}
    </Card>
  );
}
