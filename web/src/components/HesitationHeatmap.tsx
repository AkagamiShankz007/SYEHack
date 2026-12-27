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

export function HesitationHeatmap({
  pauseRatio,
  fillerRate,
  dropRate,
  hesit,
  segments,
}: HesitationHeatmapProps) {
  const longestPauseMs = segments.reduce((max, s) => Math.max(max, s.gapBeforeMs), 0);
  const fillerCount = segments.filter((s) => s.isFiller).length;
  const totalDurationMs = segments.reduce((acc, s) => acc + s.gapBeforeMs + 240, 0);
  const wordsPerSec =
    segments.length > 0 && totalDurationMs > 0
      ? (segments.length / (totalDurationMs / 1000)).toFixed(1)
      : '0.0';

  return (
    <Card title="Hesitation waveform">
      {segments.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
          Speak or check recall to paint pause and filler timing bars.
        </p>
      ) : (
        <div
          role="img"
          aria-label={`Hesitation waveform for ${segments.length} words, ${fillerCount} fillers, longest pause ${longestPauseMs} ms`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '3px',
            height: '64px',
            padding: '10px',
            borderRadius: 'var(--kb-radius)',
            background: 'var(--kb-bg-raised)',
            border: '1px solid var(--kb-border-subtle)',
            overflowX: 'auto',
          }}
        >
          {segments.map((seg, idx) => {
            const heightPct = seg.isFiller
              ? 88
              : Math.min(92, Math.max(26, 36 + Math.round(seg.intensity * 50) + (idx % 3) * 14));
            const color = seg.isFiller ? 'var(--kb-recall-amber)' : 'var(--kb-accent-primary)';
            return (
              <div
                key={`${seg.word}-${idx}`}
                title={`${seg.word} · gap ${seg.gapBeforeMs} ms${seg.isFiller ? ' (filler)' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  height: '100%',
                  marginLeft: seg.isLongPause ? '10px' : '0',
                }}
              >
                <span
                  style={{
                    display: 'block',
                    width: '6px',
                    minWidth: '6px',
                    height: `${heightPct}%`,
                    borderRadius: '999px',
                    background: color,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      <div
        className="kb-mono"
        style={{
          marginTop: '10px',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '8px',
          fontSize: 'var(--kb-text-mono)',
          color: 'var(--kb-text-secondary)',
        }}
      >
        <div>
          <span style={{ color: 'var(--kb-text-muted)', display: 'block' }}>Longest pause</span>
          <strong>{longestPauseMs} ms</strong>
        </div>
        <div>
          <span style={{ color: 'var(--kb-text-muted)', display: 'block' }}>Fillers</span>
          <strong style={{ color: fillerCount > 0 ? 'var(--kb-recall-amber)' : undefined }}>
            {fillerCount} ({Math.round(fillerRate * 100)}%)
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--kb-text-muted)', display: 'block' }}>Pace</span>
          <strong>{wordsPerSec} w/s</strong>
        </div>
      </div>

      <div
        className="kb-mono"
        style={{
          marginTop: '8px',
          fontSize: '10px',
          color: 'var(--kb-text-muted)',
          display: 'flex',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <span>pause&gt;350ms: {Math.round(pauseRatio * 100)}%</span>
        <span>drop: {Math.round(dropRate * 100)}%</span>
        <span>hesit: {hesit.toFixed(2)}</span>
      </div>
    </Card>
  );
}
