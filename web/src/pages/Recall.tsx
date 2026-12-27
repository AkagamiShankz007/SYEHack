import { useEffect, useRef, useState } from 'react';
import type { HintResult, MarkResult } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { HesitationHeatmap, type HeatmapSegment } from '../components/HesitationHeatmap.tsx';
import { MicButton, type MicState } from '../components/MicButton.tsx';
import { Button, Card, HonestState } from '../components/kit/index.tsx';
import {
  ContradictionCard,
  DistortionReplay,
  EvidenceChip,
  HintOverlay,
  MarkBadge,
  OverrulePanel,
  type ContradictionItem,
  type DistortionReplayProps,
} from '../components/marking/index.ts';
import { getActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';
import { enqueueOfflineItem } from '../lib/offlineQueue.ts';

const WINDOW_SIZE = 10;

export function Recall() {
  const active = getActiveBook();
  const bookId = active?.bookId ?? FIXTURE_BOOK_ID;
  const allLines = active?.lines ?? FIXTURE_LINES;
  const [windowStart, setWindowStart] = useState(0);
  const lines = allLines.slice(windowStart, windowStart + WINDOW_SIZE);
  const sessionId = `${getDeviceId()}-${bookId}`;

  const [targetIdx, setTargetIdx] = useState(0);
  const targetLine = lines[targetIdx] ?? lines[0];

  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<'idle' | 'marking' | 'done' | 'offline' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [micState, setMicState] = useState<MicState>('idle');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [mode, setMode] = useState<string | null>(null);
  const [marks, setMarks] = useState<MarkResult[]>([]);
  const [hint, setHint] = useState<HintResult | null>(null);
  const [distortion, setDistortion] = useState<DistortionReplayProps | null>(null);
  const [contradictions, setContradictions] = useState<ContradictionItem[]>([]);
  const [heatmap, setHeatmap] = useState<{
    pauseRatio: number;
    fillerRate: number;
    dropRate: number;
    hesit: number;
    segments: HeatmapSegment[];
  }>({ pauseRatio: 0, fillerRate: 0, dropRate: 0, hesit: 0, segments: [] });

  useEffect(() => {
    fetch(`${API_BASE}/api/contradictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { contradictions?: ContradictionItem[] } | null) => {
        if (data?.contradictions) setContradictions(data.contradictions);
      })
      .catch(() => {
        // Keep empty list when backend offline.
      });
  }, [bookId]);

  async function submitRecall() {
    if (!answer.trim() || lines.length === 0) return;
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
      const data = (await res.json()) as { results?: MarkResult[]; mode?: string };
      const results = data.results ?? [];
      setMode(data.mode ?? null);
      setMarks((prev) => {
        const byId = new Map(prev.map((m) => [m.lineId, m]));
        for (const next of results) {
          const existing = byId.get(next.lineId);
          if (existing?.label === 'ink') continue;
          byId.set(next.lineId, next);
        }
        return [...byId.values()];
      });
      setStatus('done');

      // Update client waveform estimate from spoken/typed transcript.
      const words = answer.trim().split(/\s+/).filter(Boolean);
      const segments: HeatmapSegment[] = words.map((word) => {
        const isFiller = /^(um|uh|er|hmm|like|matlab)$/i.test(word);
        return {
          word,
          gapBeforeMs: isFiller ? 420 : 120,
          isLongPause: isFiller,
          isFiller,
          intensity: isFiller ? 0.85 : 0.35,
        };
      });
      const fillerRate = words.length > 0 ? segments.filter((s) => s.isFiller).length / words.length : 0;
      const pauseRatio = words.length > 0 ? segments.filter((s) => s.isLongPause).length / words.length : 0;
      setHeatmap({
        pauseRatio,
        fillerRate,
        dropRate: 0,
        hesit: Math.round((pauseRatio * 0.5 + fillerRate * 0.25) * 1000) / 1000,
        segments,
      });

      // Classify distortion for the target line.
      if (targetLine) {
        fetch(`${API_BASE}/api/classify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookSays: targetLine.text, youSaid: answer.trim() }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: DistortionReplayProps | null) => {
            if (d) setDistortion(d);
          })
          .catch(() => {});
      }
    } catch {
      enqueueOfflineItem('/api/mark', payload);
      setStatus('offline');
      setStatusMsg('Offline — recall queued locally for replay on reconnect.');
    }
  }

  async function startMic() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicState('error');
      setStatus('error');
      setStatusMsg('Microphone API unavailable in this browser; type your recall instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setMicState('marking');
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 1) bin += String.fromCharCode(buf[i]);
          const res = await fetch(`${API_BASE}/api/stt`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: btoa(bin),
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            transcript?: string;
            words?: Array<{ word: string; startMs: number; endMs: number }>;
            message?: string;
            error?: string;
          };
          if (!res.ok || !data.transcript) {
            setMicState('error');
            setStatus('error');
            setStatusMsg(data.message ?? data.error ?? 'Saaras transcription unavailable; type your recall.');
            return;
          }
          setAnswer(data.transcript);
          if (Array.isArray(data.words) && data.words.length > 0) {
            const segments: HeatmapSegment[] = data.words.map((w, idx) => {
              const prev = idx > 0 ? data.words![idx - 1] : null;
              const gapBeforeMs = prev ? Math.max(0, w.startMs - prev.endMs) : 0;
              const isLongPause = prev !== null && gapBeforeMs > 350;
              const isFiller = /^(um|uh|er|hmm|like|matlab)$/i.test(w.word);
              return {
                word: w.word,
                gapBeforeMs,
                isLongPause,
                isFiller,
                intensity: Math.min(1, (isLongPause ? gapBeforeMs / 1000 : 0.1) + (isFiller ? 0.35 : 0)),
              };
            });
            const totalGaps = Math.max(0, segments.length - 1);
            const pauseRatio = totalGaps > 0 ? segments.filter((s) => s.isLongPause).length / totalGaps : 0;
            const fillerRate = segments.filter((s) => s.isFiller).length / segments.length;
            setHeatmap({
              pauseRatio: Math.round(pauseRatio * 1000) / 1000,
              fillerRate: Math.round(fillerRate * 1000) / 1000,
              dropRate: 0,
              hesit: Math.min(1, Math.round((pauseRatio * 0.5 + fillerRate * 0.25) * 1000) / 1000),
              segments,
            });
          }
          setMicState('idle');
        } catch {
          setMicState('error');
          setStatus('offline');
          setStatusMsg('Speech-to-text endpoint unreachable; type your recall instead.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setMicState('listening');
    } catch {
      setMicState('denied');
      setStatus('error');
      setStatusMsg('Microphone permission denied; type your recall instead.');
    }
  }

  function stopMic() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  async function requestHint() {
    if (!targetLine) return;
    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId: targetLine.id,
          bookId,
          text: targetLine.text,
          stallMs: 5200,
          sessionId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as HintResult;
        setHint(data);
      } else {
        setStatus('error');
        setStatusMsg(`Hint endpoint returned HTTP ${res.status}`);
      }
    } catch {
      setStatus('offline');
      setStatusMsg('Hint generation requires network; reading and recall remain available.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Returning page — close & recall">
        <p className="kb-mono" style={{ marginTop: 0, fontSize: 'var(--kb-text-mono)', color: 'var(--kb-text-muted)' }}>
          {active ? active.title : 'Fixture Book'} · Lines {windowStart + 1}–{Math.min(allLines.length, windowStart + WINDOW_SIZE)} of {allLines.length}
        </p>

        <label style={{ display: 'block', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)', marginBottom: '10px' }}>
          Target line
          <select
            value={targetIdx}
            onChange={(e) => setTargetIdx(Number(e.target.value))}
            aria-label="Select target line"
            style={{ width: '100%', marginTop: '4px', display: 'block' }}
          >
            {lines.map((line, idx) => (
              <option key={line.id} value={idx}>
                Line {line.ordinal} ({line.chapter})
              </option>
            ))}
          </select>
        </label>

        {allLines.length > WINDOW_SIZE ? (
          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <Button
              variant="secondary"
              onClick={() => {
                setWindowStart((s) => Math.max(0, s - WINDOW_SIZE));
                setTargetIdx(0);
              }}
              disabled={windowStart === 0}
            >
              Prev {WINDOW_SIZE}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setWindowStart((s) => (s + WINDOW_SIZE < allLines.length ? s + WINDOW_SIZE : s));
                setTargetIdx(0);
              }}
              disabled={windowStart + WINDOW_SIZE >= allLines.length}
            >
              Next {WINDOW_SIZE}
            </Button>
          </div>
        ) : null}

        {/* Target lines: ink = revealed, amber = revealed with badge, unmatched = NEVER rendered in DOM */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
          {lines.map((line) => {
            const mark = marks.find((m) => m.lineId === line.id);
            const isInked = mark?.label === 'ink';
            const isAmber = mark?.label === 'amber';
            const revealed = isInked || isAmber;

            return (
              <div
                key={line.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--kb-radius)',
                  border: `1px solid ${
                    isInked
                      ? 'rgba(127, 168, 255, 0.45)'
                      : isAmber
                        ? 'rgba(255, 176, 32, 0.45)'
                        : 'var(--kb-border-subtle)'
                  }`,
                  background: isInked
                    ? 'var(--kb-recall-ink-bg)'
                    : isAmber
                      ? 'var(--kb-recall-amber-bg)'
                      : 'var(--kb-bg-raised)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '8px' }}>
                  <span className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-text-muted)' }}>
                    LINE {line.ordinal}
                  </span>
                  {mark ? <MarkBadge label={mark.label} prob={mark.prob} latencyMs={mark.latencyMs} /> : null}
                </div>

                {revealed ? (
                  <p style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-quote)', color: 'var(--kb-text-primary)' }}>
                    {line.text}
                  </p>
                ) : (
                  <div
                    role="img"
                    aria-label={`Line ${line.ordinal} hidden until recalled`}
                    className="kb-redacted-line"
                  />
                )}

                {mark ? (
                  <>
                    <EvidenceChip evidence={mark.evidence} label={mark.label} prob={mark.prob} />
                    <OverrulePanel
                      bookId={bookId}
                      lineId={mark.lineId}
                      originalProb={mark.prob}
                      originalLabel={mark.label}
                    />
                  </>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Presets */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <Button variant="secondary" onClick={() => targetLine && setAnswer(targetLine.text)}>
            Exact
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (!targetLine) return;
              const words = targetLine.text.split(/\s+/);
              setAnswer(words.slice(0, Math.max(3, Math.floor(words.length * 0.78))).join(' '));
            }}
          >
            Partial
          </Button>
          <Button variant="secondary" onClick={() => setAnswer('unrelated answer about ocean currents')}>
            Wrong
          </Button>
        </div>

        <label
          htmlFor="kb-recall-input"
          style={{ display: 'block', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)', marginBottom: '4px' }}
        >
          What you recalled (spoken or typed)
        </label>
        <textarea
          id="kb-recall-input"
          name="recallAnswer"
          rows={3}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Tell the passage back in your own words..."
          style={{ width: '100%' }}
        />

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
          <Button onClick={() => void submitRecall()} disabled={!answer.trim() || status === 'marking'}>
            {status === 'marking' ? 'Scoring…' : 'Check recall'}
          </Button>
          <Button variant="secondary" onClick={() => void requestHint()}>
            Stall hint (≥5 s)
          </Button>
          <MicButton
            state={micState}
            onStart={() => void startMic()}
            onStop={stopMic}
          />
        </div>

        {status === 'marking' ? (
          <div style={{ marginTop: '10px' }}>
            <HonestState status="loading" message="Scoring recall against book lines..." />
          </div>
        ) : null}
        {(status === 'offline' || status === 'error') && statusMsg ? (
          <div style={{ marginTop: '10px' }}>
            <HonestState status={status === 'offline' ? 'offline' : 'error'} message={statusMsg} />
          </div>
        ) : null}
      </Card>

      {hint ? <HintOverlay hint={hint} onDismiss={() => setHint(null)} /> : null}

      <HesitationHeatmap {...heatmap} />

      {distortion ? <DistortionReplay {...distortion} /> : null}

      <ContradictionCard items={contradictions} />

      <p className="kb-mono" style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kb-text-mono)', color: 'var(--kb-text-muted)' }}>
        mode: {mode ?? 'not yet scored'} · thresholds: 0.750 amber / 0.850 ink / 0.900 finish
      </p>
    </div>
  );
}
