import { Card } from './kit/index.tsx';

export interface ChapterMapNodeView {
  chapter: string;
  totalLines: number;
  inkedLines: number;
  amberLines: number;
  coveragePct: number;
  fogState: 'fog' | 'partial' | 'clear';
}

export interface FogChapterMapProps {
  nodes: ChapterMapNodeView[];
  clearedChapters: number;
  totalChapters: number;
}

/**
 * F18 — Fog-of-war chapter map component (mounted on Arjun's Progress screen).
 */
export function FogChapterMap({
  nodes,
  clearedChapters,
  totalChapters,
}: FogChapterMapProps) {
  return (
    <Card title={`Fog-of-war chapter map (${clearedChapters}/${totalChapters} clear)`}>
      {nodes.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          No chapters tracked yet.
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: '0.5rem',
          }}
        >
          {nodes.map((node) => {
            const bg =
              node.fogState === 'clear'
                ? 'rgba(30, 26, 22, 0.08)'
                : node.fogState === 'partial'
                  ? 'rgba(180, 83, 9, 0.12)'
                  : 'rgba(30, 26, 22, 0.03)';
            return (
              <div
                key={node.chapter}
                style={{
                  padding: '0.6rem',
                  borderRadius: 'var(--kb-radius)',
                  border: '1px solid var(--kb-border)',
                  background: bg,
                  opacity: node.fogState === 'fog' ? 0.65 : 1,
                }}
              >
                <div style={{ fontSize: 'var(--kb-text-xs)', fontWeight: 600 }}>{node.chapter}</div>
                <div style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginTop: '0.2rem' }}>
                  {node.coveragePct}% inked · {node.inkedLines}/{node.totalLines}
                </div>
                {node.amberLines > 0 ? (
                  <div style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
                    {node.amberLines} amber
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
