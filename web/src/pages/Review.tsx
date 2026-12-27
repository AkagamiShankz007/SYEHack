import { useEffect, useState } from 'react';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { FogChapterMap, type ChapterMapNodeView } from '../components/FogChapterMap.tsx';
import { Card, HonestState } from '../components/kit/index.tsx';
import { WeeklyReportCard, type WeeklyReportView } from '../components/WeeklyReportCard.tsx';
import { getActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';

interface ProgressPayload {
  chapterMap?: {
    nodes: ChapterMapNodeView[];
    clearedChapters: number;
    totalChapters: number;
  };
  forgettingDates?: Array<{ chapter: string; dueDate: string }>;
}

export function Review() {
  const active = getActiveBook();
  const bookId = active?.bookId ?? FIXTURE_BOOK_ID;
  const lines = active?.lines ?? FIXTURE_LINES;

  const [nodes, setNodes] = useState<ChapterMapNodeView[]>([]);
  const [cleared, setCleared] = useState(0);
  const [totalChapters, setTotalChapters] = useState(0);
  const [weekly, setWeekly] = useState<WeeklyReportView | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline'>('loading');

  useEffect(() => {
    let mounted = true;
    async function load() {
      setStatus('loading');
      try {
        const [pRes, wRes] = await Promise.all([
          fetch(`${API_BASE}/api/progress/${encodeURIComponent(bookId)}`),
          fetch(`${API_BASE}/api/report/weekly`),
        ]);
        if (!mounted) return;

        if (pRes.ok) {
          const pData = (await pRes.json()) as ProgressPayload;
          if (pData.chapterMap) {
            setNodes(pData.chapterMap.nodes);
            setCleared(pData.chapterMap.clearedChapters);
            setTotalChapters(pData.chapterMap.totalChapters);
          }
        }
        if (wRes.ok) {
          const wData = (await wRes.json()) as Partial<WeeklyReportView>;
          if (
            typeof wData.windowDays === 'number' &&
            typeof wData.retentionRatio === 'number' &&
            Number.isFinite(wData.retentionRatio)
          ) {
            setWeekly(wData as WeeklyReportView);
          }
        }
        setStatus(pRes.ok || wRes.ok ? 'ready' : 'offline');
      } catch {
        if (!mounted) return;
        setStatus('offline');
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [bookId]);

  const chapters = [...new Set(lines.map((l) => l.chapter))];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      {status === 'loading' ? (
        <HonestState status="loading" message="Loading chapter progress and weekly report..." />
      ) : null}
      {status === 'offline' ? (
        <HonestState
          status="offline"
          message="Progress backend unreachable — showing empty states instead of fake counts."
        />
      ) : null}

      <Card title={`Line map · ${active ? active.title : 'Fixture Book'}`}>
        <div
          aria-label={`${lines.length} lines in book`}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}
        >
          {lines.slice(0, 60).map((line) => (
            <span
              key={line.id}
              title={`Line ${line.ordinal}: ${line.chapter}`}
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '3px',
                background: 'var(--kb-bg-raised)',
                border: '1px solid var(--kb-border-subtle)',
              }}
            />
          ))}
        </div>
        <p className="kb-mono" style={{ margin: '8px 0 0', fontSize: 'var(--kb-text-mono)', color: 'var(--kb-text-muted)' }}>
          {lines.length} lines across {chapters.length} chapter(s)
        </p>
      </Card>

      <Card title="Forgetting-date chips">
        {chapters.length === 0 ? (
          <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
            No chapters scheduled yet.
          </p>
        ) : (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {chapters.map((ch) => (
              <span key={ch} className="kb-badge">
                {ch}: pending FSRS
              </span>
            ))}
          </div>
        )}
      </Card>

      <FogChapterMap
        nodes={nodes}
        clearedChapters={cleared}
        totalChapters={totalChapters || chapters.length}
      />

      {weekly ? (
        <WeeklyReportCard report={weekly} />
      ) : (
        <Card title="Weekly retention report">
          <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
            Connect to the server to view measured weekly retention.
          </p>
        </Card>
      )}
    </div>
  );
}
