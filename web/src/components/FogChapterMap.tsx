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

const FOG_META = {
  clear: { label: 'CLEAR', border: 'var(--kb-accent-primary)', bg: 'rgba(198, 255, 61, 0.12)', text: 'var(--kb-accent-primary)' },
  partial: { label: 'PARTIAL', border: 'var(--kb-recall-amber)', bg: 'var(--kb-recall-amber-bg)', text: 'var(--kb-recall-amber)' },
  fog: { label: 'FOG', border: 'var(--kb-border-subtle)', bg: 'var(--kb-bg-raised)', text: 'var(--kb-text-muted)' },
} as const;

export function FogChapterMap({
  nodes,
  clearedChapters,
  totalChapters,
}: FogChapterMapProps) {
  return (
    <Card title={`Fog-of-war chapter map (${clearedChapters}/${totalChapters} clear)`}>
      {nodes.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
          No chapters tracked yet.
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '8px',
          }}
        >
          {nodes.map((node) => {
            const meta = FOG_META[node.fogState];
            return (
              <div
                key={node.chapter}
                style={{
                  padding: '10px',
                  borderRadius: 'var(--kb-radius)',
                  border: `1px solid ${meta.border}`,
                  background: meta.bg,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <span className="kb-mono" style={{ fontSize: '10px', fontWeight: 600, color: meta.text }}>
                  {meta.label}
                </span>
                <div
                  style={{
                    fontSize: 'var(--kb-text-caption)',
                    fontWeight: 600,
                    color: 'var(--kb-text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={node.chapter}
                >
                  {node.chapter}
                </div>
                <div className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-text-secondary)' }}>
                  {node.coveragePct}% · {node.inkedLines}/{node.totalLines}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
