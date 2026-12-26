import { useState } from 'react';
import type { HintResult, MarkResult } from '../../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../../packages/fixtures/index.ts';
import { Button, Card, HonestState } from '../kit/index.tsx';
import { EvidenceChip } from './EvidenceChip.tsx';
import { MarkBadge } from './MarkBadge.tsx';
import { OverrulePanel } from './OverrulePanel.tsx';

const API_BASE = 'http://127.0.0.1:3001';

interface LiveMarkResponse {
  results: MarkResult[];
  mode: 'prism' | 'deterministic-fallback';
  queue: { priority: string; depth: number; activeCount: number };
}

/**
 * Interactive Checkpoint 2 widget calling live POST /api/mark and POST /api/hint.
 * Shows honest server mode (prism vs deterministic-fallback) and honest error states.
 */
export function LiveMarkDemo() {
  const demoLines = FIXTURE_LINES.slice(0, 5);
  const [lineIdx, setLineIdx] = useState(3);
  const selectedLine = demoLines[lineIdx] ?? demoLines[0];

  const [answer, setAnswer] = useState(selectedLine.text);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mark, setMark] = useState<MarkResult | null>(null);
  const [mode, setMode] = useState<'prism' | 'deterministic-fallback' | null>(null);
  const [hint, setHint] = useState<HintResult | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  async function runMark() {
    if (!answer.trim()) return;
    setLoading(true);
    setError(null);
    setHint(null);
    setHintError(null);
    try {
      const res = await fetch(`${API_BASE}/api/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-lane': 'demo' },
        body: JSON.stringify({
          bookId: FIXTURE_BOOK_ID,
          lineIds: [selectedLine.id],
          answer: answer.trim(),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as LiveMarkResponse;
      setMark(data.results[0] ?? null);
      setMode(data.mode);
    } catch (err) {
      setMark(null);
      setMode(null);
      setError(
        err instanceof Error
          ? `Mark server error: ${err.message}. Start it with npm run dev:mark.`
          : 'Mark server unreachable. Start it with npm run dev:mark.',
      );
    } finally {
      setLoading(false);
    }
  }

  async function requestHint() {
    setHintError(null);
    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId: selectedLine.id,
          bookId: FIXTURE_BOOK_ID,
          text: selectedLine.text,
          stallMs: 5200,
          sessionId: 'checkpoint-2-demo',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as HintResult;
      setHint(data);
    } catch {
      setHintError('Hint endpoint unreachable. Start server with npm run dev:mark.');
    }
  }

  function handleSelectLine(idx: number) {
    setLineIdx(idx);
    const next = demoLines[idx] ?? demoLines[0];
    setAnswer(next.text);
    setMark(null);
    setHint(null);
    setError(null);
  }

  return (
    <Card title="Live recall check (POST /api/mark)">
      <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
        Test Sarvam Prism calibrated marking live against a line from the fixture book.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-2)' }}>
        <label style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Target line
          <select
            value={lineIdx}
            onChange={(e) => handleSelectLine(Number(e.target.value))}
            aria-label="Select target line"
            style={{
              display: 'block',
              width: '100%',
              marginTop: 'var(--kb-space-1)',
              padding: '0.45rem 0.6rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
              fontSize: 'var(--kb-text-sm)',
            }}
          >
            {demoLines.map((line, idx) => (
              <option key={line.id} value={idx}>
                Line {line.ordinal}: {line.text.slice(0, 56)}…
              </option>
            ))}
          </select>
        </label>

        <blockquote
          style={{
            margin: 0,
            padding: 'var(--kb-space-2) var(--kb-space-3)',
            borderLeft: '2px solid var(--kb-border)',
            fontFamily: 'var(--kb-font-serif)',
            fontSize: 'var(--kb-text-sm)',
            color: 'var(--kb-ink-muted)',
          }}
        >
          {selectedLine.text}
        </blockquote>

        <div style={{ display: 'flex', gap: 'var(--kb-space-2)', flexWrap: 'wrap' }}>
          <Button variant="secondary" onClick={() => setAnswer(selectedLine.text)}>
            Exact
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const words = selectedLine.text.split(/\s+/);
              setAnswer(words.slice(0, Math.max(3, Math.floor(words.length * 0.78))).join(' '));
            }}
          >
            Partial
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAnswer('something unrelated about trains on Mars')}
          >
            Wrong
          </Button>
        </div>

        <label style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          What you recalled (spoken transcript)
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={2}
            aria-label="Recall answer transcript"
            style={{
              display: 'block',
              width: '100%',
              marginTop: 'var(--kb-space-1)',
              padding: '0.5rem 0.6rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
              fontFamily: 'var(--kb-font-sans)',
              fontSize: 'var(--kb-text-sm)',
            }}
          />
        </label>

        <div style={{ display: 'flex', gap: 'var(--kb-space-2)', flexWrap: 'wrap' }}>
          <Button disabled={loading || !answer.trim()} onClick={() => void runMark()}>
            {loading ? 'Marking…' : 'Check recall'}
          </Button>
          <Button variant="secondary" onClick={() => void requestHint()}>
            Stall hint (≥5 s)
          </Button>
        </div>
      </div>

      {error ? (
        <div style={{ marginTop: 'var(--kb-space-3)' }}>
          <HonestState status="error" message={error} onRetry={() => void runMark()} />
        </div>
      ) : null}

      {mark ? (
        <div
          style={{
            marginTop: 'var(--kb-space-3)',
            paddingTop: 'var(--kb-space-3)',
            borderTop: '1px solid var(--kb-border)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 'var(--kb-space-2)',
              flexWrap: 'wrap',
            }}
          >
            <MarkBadge label={mark.label} prob={mark.prob} latencyMs={mark.latencyMs} />
            <span style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-faint)' }}>
              mode: {mode} · {mark.latencyMs} ms
            </span>
          </div>
          <EvidenceChip evidence={mark.evidence} label={mark.label} prob={mark.prob} />
          <OverrulePanel
            bookId={FIXTURE_BOOK_ID}
            lineId={mark.lineId}
            originalProb={mark.prob}
            originalLabel={mark.label}
          />
        </div>
      ) : null}

      {hintError ? (
        <p role="alert" style={{ marginTop: 'var(--kb-space-2)', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-danger)' }}>
          {hintError}
        </p>
      ) : null}

      {hint && hint.kind === 'whisper' ? (
        <div
          role="status"
          style={{
            marginTop: 'var(--kb-space-2)',
            padding: 'var(--kb-space-2) var(--kb-space-3)',
            borderRadius: 'var(--kb-radius)',
            border: '1px solid var(--kb-border)',
            background: 'var(--kb-paper-muted)',
            fontSize: 'var(--kb-text-xs)',
          }}
        >
          <strong>Whisper hint:</strong> {hint.payload.text}{' '}
          <span style={{ color: 'var(--kb-ink-faint)' }}>
            ({hint.auxiliaryModel}{hint.cached ? ' · cached' : ''})
          </span>
        </div>
      ) : null}
    </Card>
  );
}
