import { useState } from 'react';
import type { HintResult, MarkResult } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState } from '../components/kit/index.tsx';
import { HesitationHeatmap, type HeatmapSegment } from '../components/HesitationHeatmap.tsx';
import { HintOverlay } from '../components/marking/index.ts';
import { ReturningPage } from '../components/ReturningPage.tsx';
import { getActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';
import { enqueueOfflineItem } from '../lib/offlineQueue.ts';

const WINDOW_SIZE = 10;

/**
 * F12 Returning Page screen — blank -> speak -> ink canvas mounting Chiranth's
 * <ReturningPage /> (badges, evidence chips, overrule panel), <HintOverlay />,
 * and Akhilesh's <HesitationHeatmap /> (F16).
 */
export function Recall() {
  const active = getActiveBook();
  const bookId = active?.bookId ?? FIXTURE_BOOK_ID;
  const allLines = active?.lines ?? FIXTURE_LINES;
  const [windowStart, setWindowStart] = useState(0);
  const lines = allLines.slice(windowStart, windowStart + WINDOW_SIZE);
  const sessionId = `${getDeviceId()}-${bookId}`;

  const [blanked, setBlanked] = useState(true);
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<'idle' | 'marking' | 'done' | 'offline' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [marks, setMarks] = useState<MarkResult[]>([]);
  const [hint, setHint] = useState<HintResult | null>(null);
  const [heatmap, setHeatmap] = useState<{
    pauseRatio: number;
    fillerRate: number;
    dropRate: number;
    hesit: number;
    segments: HeatmapSegment[];
  }>({ pauseRatio: 0, fillerRate: 0, dropRate: 0, hesit: 0, segments: [] });

  async function submitRecall() {
    if (!answer.trim()) return;
    setStatus('marking');
    setStatusMsg(null);
    const payload = {
      bookId,
      lineIds: lines.map((l) => l.id),
      answer: answer.trim(),
    };

    try {
      const res = await fetch(`${API_BASE}/api/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStatus('error');
        setStatusMsg(err.error ?? `Mark endpoint returned HTTP ${res.status}`);
        return;
      }
      const data = (await res.json()) as { results?: MarkResult[] };
      const results = data.results ?? [];
      setMarks((prev) => {
        const byId = new Map(prev.map((m) => [m.lineId, m]));
        for (const next of results) {
          const existing = byId.get(next.lineId);
          // Keep already-inked lines revealed as the reader recalls one line at a time.
          if (existing?.label === 'ink') continue;
          byId.set(next.lineId, next);
        }
        return [...byId.values()];
      });
      setStatus('done');

      // Lightweight client pause/filler estimate for typed demo input.
      const words = answer.trim().split(/\s+/).filter(Boolean);
      const segments: HeatmapSegment[] = words.map((word) => {
        const isFiller = /^(um|uh|er|hmm|like|matlab)$/i.test(word);
        return { word, gapBeforeMs: 120, isLongPause: false, isFiller, intensity: isFiller ? 0.6 : 0.05 };
      });
      const fillerRate = words.length > 0 ? segments.filter((s) => s.isFiller).length / words.length : 0;
      setHeatmap({ pauseRatio: 0, fillerRate, dropRate: 0, hesit: Math.round(fillerRate * 250) / 1000, segments });
    } catch {
      enqueueOfflineItem('/api/mark', payload);
      setStatus('offline');
      setStatusMsg('Offline — recall queued in IndexedDB/local queue for replay on reconnect.');
    }
  }

  async function requestHint() {
    const first = lines[0];
    if (!first) return;
    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId: first.id,
          bookId,
          text: first.text,
          stallMs: 5200,
          sessionId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as HintResult;
        setHint(data);
      }
    } catch {
      setStatus('offline');
      setStatusMsg('Hint generation requires network; reading and recall remain available.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Returning page — close & recall (F12)">
        <p style={{ marginTop: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          {active ? active.title : 'Fixture Book'} · Lines {windowStart + 1}–{Math.min(allLines.length, windowStart + WINDOW_SIZE)} of {allLines.length}
        </p>
        {allLines.length > WINDOW_SIZE ? (
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.6rem' }}>
            <Button
              variant="secondary"
              onClick={() => setWindowStart((s) => Math.max(0, s - WINDOW_SIZE))}
              disabled={windowStart === 0}
            >
              Prev {WINDOW_SIZE}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setWindowStart((s) => (s + WINDOW_SIZE < allLines.length ? s + WINDOW_SIZE : s))}
              disabled={windowStart + WINDOW_SIZE >= allLines.length}
            >
              Next {WINDOW_SIZE}
            </Button>
          </div>
        ) : null}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.75rem' }}>
          {lines.map((line) => {
            const mark = marks.find((m) => m.lineId === line.id);
            const isInked = mark?.label === 'ink';
            const isAmber = mark?.label === 'amber';
            const shouldBlur = blanked && !isInked && !isAmber;
            return (
              <div
                key={line.id}
                style={{
                  padding: '0.4rem 0.6rem',
                  borderRadius: 'var(--kb-radius)',
                  border: isAmber
                    ? '1px solid rgba(180,83,9,0.45)'
                    : '1px solid var(--kb-border)',
                  background: isInked
                    ? 'rgba(0,0,0,0.04)'
                    : isAmber
                      ? 'rgba(180,83,9,0.09)'
                      : 'transparent',
                  fontFamily: 'var(--kb-font-serif)',
                }}
              >
                <div
                  style={{
                    color: shouldBlur
                      ? 'transparent'
                      : isAmber
                        ? 'rgb(146, 64, 14)'
                        : 'var(--kb-ink)',
                    textShadow: shouldBlur ? '0 0 10px rgba(30,26,22,0.45)' : 'none',
                    filter: shouldBlur ? 'blur(4px)' : 'none',
                    userSelect: shouldBlur ? 'none' : 'auto',
                  }}
                >
                  {line.text}
                </div>
                {mark && (isInked || isAmber) ? (
                  <div style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginTop: '0.25rem' }}>
                    {isInked ? 'ink' : 'amber (close)'} · p={mark.prob.toFixed(2)}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <label
          htmlFor="kb-recall-input"
          style={{ display: 'block', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginBottom: '0.25rem' }}
        >
          Speak or type what you remember
        </label>
        <textarea
          id="kb-recall-input"
          name="recallAnswer"
          rows={3}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Tell the passage back in your own words..."
          style={{
            width: '100%',
            padding: '0.6rem',
            borderRadius: 'var(--kb-radius)',
            border: '1px solid var(--kb-border)',
            background: 'var(--kb-paper)',
            color: 'var(--kb-ink)',
            boxSizing: 'border-box',
          }}
        />

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
          <Button onClick={() => void submitRecall()} disabled={!answer.trim() || status === 'marking'}>
            Check recall
          </Button>
          <Button variant="secondary" onClick={() => setBlanked((b) => !b)}>
            {blanked ? 'Peek lines' : 'Blank lines'}
          </Button>
          <Button variant="secondary" onClick={() => void requestHint()}>
            Need a hint (5 s stall)
          </Button>
        </div>

        {status === 'marking' && <div style={{ marginTop: '0.5rem' }}><HonestState status="loading" message="Scoring recall..." /></div>}
        {(status === 'offline' || status === 'error') && statusMsg && (
          <div style={{ marginTop: '0.5rem' }}>
            <HonestState status={status === 'offline' ? 'offline' : 'error'} message={statusMsg} />
          </div>
        )}
      </Card>

      {hint ? (
        <HintOverlay
          hint={hint}
          onDismiss={() => setHint(null)}
        />
      ) : null}

      <HesitationHeatmap {...heatmap} />

      {/* Chiranth's mounted <MarkBadge>, <EvidenceChip>, and <OverrulePanel> slot */}
      <ReturningPage />
    </div>
  );
}
