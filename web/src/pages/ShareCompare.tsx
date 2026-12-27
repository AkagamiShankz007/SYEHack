import { useEffect, useState } from 'react';
import {
  FIXTURE_BOOK_ID,
  FIXTURE_HABIT_STATE,
  FIXTURE_MARKS,
  FIXTURE_SESSION_EVENTS,
} from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState } from '../components/kit/index.tsx';
import { apiFetch } from '../lib/api.ts';

interface ShareResponse {
  card: {
    width: number;
    height: number;
    inkedCount: number;
    amberCount: number;
    blankCount: number;
    honestAccuracyPct: number;
    svg: string;
  };
  reel: {
    totalDurationMs: number;
    maxDurationMs: number;
    beats: { index: number; eventType: string; caption: string; durationMs: number }[];
    postCopy: string;
  };
}

export function ShareCompare() {
  const [data, setData] = useState<ShareResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  async function generateShare() {
    setStatus('loading');
    try {
      const res = await apiFetch<ShareResponse>('/api/share/card', {
        method: 'POST',
        body: JSON.stringify({
          bookId: FIXTURE_BOOK_ID,
          marks: FIXTURE_MARKS,
          habit: FIXTURE_HABIT_STATE,
          events: FIXTURE_SESSION_EVENTS,
        }),
      });
      setData(res);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  useEffect(() => {
    void generateShare();
  }, []);

  function downloadCard() {
    if (!data) return;
    const blob = new Blob([data.card.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kitaab-band-${FIXTURE_BOOK_ID}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (status === 'loading') {
    return <HonestState status="loading" message="Rendering 1080×1350 Memory Fingerprint card and 20s highlight reel..." />;
  }

  if (status === 'error' || !data) {
    return (
      <HonestState
        status="error"
        message="Could not reach /api/share/card. No fake card numbers are shown."
        onRetry={() => void generateShare()}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title={`Memory Fingerprint (${data.card.width}×${data.card.height})`}>
        <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)' }}>
          <strong>{data.card.honestAccuracyPct}% honest accuracy</strong> · {data.card.inkedCount} inked ·{' '}
          {data.card.amberCount} amber · {data.card.blankCount} blank
        </p>
        <div
          style={{ border: '1px solid var(--kb-border)', borderRadius: '8px', overflow: 'hidden', maxWidth: '280px' }}
          dangerouslySetInnerHTML={{ __html: data.card.svg }}
        />
        <div style={{ marginTop: 'var(--kb-space-3)' }}>
          <Button onClick={downloadCard}>Save Share Card (1080×1350)</Button>
        </div>
      </Card>

      <Card title={`20s Auto-Highlight Reel (${(data.reel.totalDurationMs / 1000).toFixed(1)}s)`}>
        <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
          {data.reel.postCopy}
        </p>
        <ol style={{ paddingLeft: '1.25rem', marginBottom: 0, fontSize: 'var(--kb-text-sm)' }}>
          {data.reel.beats.map((b) => (
            <li key={b.index}>
              <strong>[{b.eventType}]</strong> {b.caption} ({(b.durationMs / 1000).toFixed(1)}s)
            </li>
          ))}
        </ol>
      </Card>

      <Card title="How we compare">
        <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-secondary)' }}>
          Competitor figures are intentionally omitted until sourced public citations are supplied. Our own measured
          numbers live on the <strong>Benchmark</strong> and <strong>Proof Wall</strong> screens.
        </p>
      </Card>
    </div>
  );
}
