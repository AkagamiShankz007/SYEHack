import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';
import { startMicCapture, type MicController } from '../lib/mic.ts';
import { markChapterCompleted } from '../lib/journeyProgress.ts';

interface BookSummary {
  bookId: string;
  title: string;
  lang: string;
  lineCount: number;
}

interface BookLineView {
  id: string;
  ordinal: number;
  text: string;
}

interface BookDetail {
  bookId: string;
  title: string;
  lang: string;
  sections: Array<{
    id: string;
    title: string;
    lines: BookLineView[];
  }>;
}

interface MarkRow {
  lineId: string;
  prob: number;
  label: 'ink' | 'amber' | 'null';
  evidence?: string;
  lock?: { kind: 'number' | 'quote'; said: string; text: string };
  latencyMs: number;
  mode?: string;
}

interface MishearingChip {
  lineId: string;
  heard: string;
  token: string;
  distance: number;
}

interface ForecastBlock {
  nowLines: number;
  weekLines: number;
  monthLines: number;
  totalLines: number;
  fadingPhrases: string[];
  sentence: string;
}

interface LiveRowState {
  label: 'ink' | 'amber' | 'null';
  lock?: { kind: 'number' | 'quote'; said: string; text: string };
  final?: boolean;
}

function getWsBase(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3001';
  if (API_BASE && API_BASE.startsWith('http')) {
    return API_BASE.replace(/^http/, 'ws');
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

export function ReturnStory() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [bookId, setBookId] = useState('sample-indian-railways-dates');
  const [book, setBook] = useState<BookDetail | null>(null);
  const [sectionIdx, setSectionIdx] = useState(0);

  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [marking, setMarking] = useState(false);
  const [round, setRound] = useState<1 | 2>(1);
  const [round1Kept, setRound1Kept] = useState<number | null>(null);
  const [showSection, setShowSection] = useState(false);

  const [liveStates, setLiveStates] = useState<Record<string, LiveRowState>>({});
  const [results, setResults] = useState<MarkRow[] | null>(null);
  const [mishearings, setMishearings] = useState<MishearingChip[]>([]);
  const [forecast, setForecast] = useState<ForecastBlock | null>(null);
  const [modeUsed, setModeUsed] = useState<string>('');
  const [attemptMs, setAttemptMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicController | null>(null);

  useEffect(() => {
    void fetch(`${API_BASE}/api/books`)
      .then((r) => r.json())
      .then((d: { books?: BookSummary[] }) => {
        if (Array.isArray(d.books) && d.books.length > 0) setBooks(d.books);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void fetch(`${API_BASE}/api/books/${encodeURIComponent(bookId)}`)
      .then((r) => r.json())
      .then((d: BookDetail) => {
        if (d.sections) {
          setBook(d);
          setSectionIdx(0);
          setResults(null);
          setLiveStates({});
          setForecast(null);
          setMishearings([]);
          setTranscript('');
          setRound(1);
          setRound1Kept(null);
          setShowSection(false);
        }
      })
      .catch(() => setError('Could not load book from server.'));
  }, [bookId]);

  const section = book?.sections[sectionIdx] ?? null;
  const activeLines = section
    ? round === 2 && results
      ? section.lines.filter((l) => results.find((r) => r.lineId === l.id)?.label !== 'ink')
      : section.lines
    : [];

  const cleanupMedia = useCallback(() => {
    if (micRef.current) {
      micRef.current.stop();
      micRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => cleanupMedia, [cleanupMedia]);

  const openSessionSocket = useCallback(async (): Promise<WebSocket> => {
    if (!section || !book) throw new Error('No active section');
    const sessRes = await fetch(`${API_BASE}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: book.bookId,
        sectionId: section.id,
        deviceId: getDeviceId(),
        lang: book.lang,
      }),
    });
    if (!sessRes.ok) throw new Error('Could not create session');
    const sess = (await sessRes.json()) as { id: string; token: string };

    const ws = new WebSocket(`${getWsBase()}/ws/recall?sessionId=${sess.id}&token=${sess.token}`);
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          event?: string;
          text?: string;
          lineId?: string;
          label?: 'ink' | 'amber' | 'null';
          lock?: { kind: 'number' | 'quote'; said: string; text: string };
          final?: boolean;
          results?: MarkRow[];
          mishearings?: MishearingChip[];
          forecast?: ForecastBlock;
          mode?: string;
          msFromDoneToVerdict?: number;
          message?: string;
        };

        if (msg.event === 'stt_partial' || msg.event === 'stt_final') {
          if (msg.text) setTranscript(msg.text);
        } else if (msg.event === 'line_state' && msg.lineId && msg.label) {
          setLiveStates((prev) => ({
            ...prev,
            [msg.lineId!]: { label: msg.label!, lock: msg.lock, final: msg.final },
          }));
        } else if (msg.event === 'marking') {
          setMarking(true);
        } else if (msg.event === 'done' && Array.isArray(msg.results)) {
          setMarking(false);
          setResults(msg.results);
          setMishearings(msg.mishearings ?? []);
          setForecast(msg.forecast ?? null);
          setModeUsed(msg.mode ?? '');
          setAttemptMs(typeof msg.msFromDoneToVerdict === 'number' ? msg.msFromDoneToVerdict : null);

          const keptCount = msg.results.filter((r) => r.label === 'ink' && !r.lock).length;
          if (round === 1) {
            setRound1Kept(keptCount);
            if (keptCount > 0) markChapterCompleted(section.id, keptCount);
          }
          cleanupMedia();
        } else if (msg.event === 'error' && msg.message) {
          setMarking(false);
          setError(msg.message);
          cleanupMedia();
        }
      } catch {
        // ignore malformed frame
      }
    };

    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('WebSocket failed'));
    });

    ws.send(JSON.stringify({ event: 'hello', lang: book.lang }));
    return ws;
  }, [book, cleanupMedia, round, section]);

  async function startSpeaking() {
    setError(null);
    setResults(null);
    setLiveStates({});
    try {
      const ws = await openSessionSocket();
      const handle = await startMicCapture({
        onChunk: (chunkB64) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'audio_input', audio: chunkB64 }));
          }
        },
        onError: () => {
          cleanupMedia();
          setError('Microphone is blocked, so type instead.');
        },
      });
      micRef.current = handle;
      setListening(true);
    } catch {
      cleanupMedia();
      setError('Microphone is blocked, so type instead.');
    }
  }

  function stopAndMarkVoice() {
    if (micRef.current) {
      micRef.current.stop();
      micRef.current = null;
    }
    setListening(false);
    setMarking(true);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'speech_end' }));
    }
  }

  async function markTyped() {
    if (!transcript.trim() || !section || !book) return;
    setError(null);
    setMarking(true);
    setLiveStates({});
    try {
      const ws = await openSessionSocket();
      ws.send(JSON.stringify({ event: 'text', text: transcript.trim() }));
    } catch {
      setMarking(false);
      setError('The judge is offline. Your words are saved.');
    }
  }

  async function confirmMishearing(chip: MishearingChip) {
    if (!book || !section) return;
    const corrected = transcript.replace(new RegExp(chip.heard, 'gi'), chip.token);
    setTranscript(corrected);
    setMishearings((prev) => prev.filter((c) => c.lineId !== chip.lineId));
    setMarking(true);
    try {
      const ws = await openSessionSocket();
      ws.send(JSON.stringify({ event: 'text', text: corrected }));
    } catch {
      setMarking(false);
      setError('The judge is offline. Your words are saved.');
    }
  }

  function startRound2() {
    setRound(2);
    setTranscript('');
    setLiveStates({});
    setError(null);
  }

  const keptNow = results ? results.filter((r) => r.label === 'ink' && !r.lock).length : 0;
  const liveResolvedCount = Object.values(liveStates).filter((s) => s.label === 'ink' && !s.lock).length;

  return (
    <section className="kbj-screen" style={{ paddingBottom: '96px', gap: '14px' }}>
      <div className="kbj-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>Tell it back</h1>
          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--kb-text-muted)' }}>
            {results
              ? `${keptNow} of ${results.length} lines`
              : `${liveResolvedCount} of ${activeLines.length} lines`}
          </span>
        </div>
        <p style={{ margin: '6px 0 0', fontSize: '15px', color: 'var(--kb-text-muted)' }}>
          Say what you remember in your own words. Exact wording is not needed.
        </p>

        {books.length > 0 && (
          <select
            className="kbj-input"
            style={{ marginTop: '12px', minHeight: '44px' }}
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            aria-label="Choose book"
          >
            {books.map((b) => (
              <option key={b.bookId} value={b.bookId}>
                {b.title} ({b.lineCount} lines)
              </option>
            ))}
          </select>
        )}

        {round === 2 && (
          <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: 700, color: 'var(--kb-accent-primary)' }}>
            Round 2: try the {activeLines.length} lines you missed
          </div>
        )}
      </div>

      <div className="kbj-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <textarea
          className="kbj-input"
          rows={4}
          style={{ fontSize: '15px', minHeight: '100px' }}
          placeholder="Or type what you remember…"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {!listening ? (
            <button
              type="button"
              className="kbj-btn"
              style={{ flex: 1, minHeight: '44px' }}
              onClick={() => void startSpeaking()}
              disabled={marking}
            >
              Start speaking
            </button>
          ) : (
            <button
              type="button"
              className="kbj-btn"
              style={{ flex: 1, minHeight: '44px', background: '#ef4444', color: '#fff' }}
              onClick={stopAndMarkVoice}
            >
              I’m done
            </button>
          )}
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            style={{ flex: 1, minHeight: '44px' }}
            onClick={() => void markTyped()}
            disabled={!transcript.trim() || marking || listening}
          >
            {marking ? 'Marking…' : 'Mark what I said'}
          </button>
        </div>

        {listening && (
          <div style={{ fontSize: '13px', color: 'var(--kb-accent-primary)', fontWeight: 700 }}>
            Listening via Saaras v4…
          </div>
        )}
      </div>

      {error && (
        <div className="kbj-card" style={{ padding: '14px', borderColor: '#ef4444', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      {/* Mishearing triage chips */}
      {mishearings.length > 0 && (
        <div className="kbj-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {mishearings.map((chip) => (
            <div key={chip.lineId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '14px' }}>
                We may have misheard “{chip.heard}” for “{chip.token}”.
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="kbj-btn"
                  style={{ minHeight: '36px', padding: '0 12px', fontSize: '13px' }}
                  onClick={() => void confirmMishearing(chip)}
                >
                  Yes, I said it
                </button>
                <button
                  type="button"
                  className="kbj-btn kbj-btn--secondary"
                  style={{ minHeight: '36px', padding: '0 12px', fontSize: '13px' }}
                  onClick={() => setMishearings((prev) => prev.filter((c) => c.lineId !== chip.lineId))}
                >
                  No
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live ink & final verdict matrix */}
      {(Object.keys(liveStates).length > 0 || results) && section && (
        <div className="kbj-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '17px' }}>
              {results ? `You kept ${keptNow} of ${results.length} lines.` : 'Live ink'}
            </strong>
            {attemptMs !== null && (
              <span style={{ fontSize: '12px', color: 'var(--kb-text-muted)' }}>
                {modeUsed || 'prism'} · {attemptMs} ms
              </span>
            )}
          </div>

          {round === 2 && round1Kept !== null && results && (
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--kb-accent-primary)' }}>
              Round 1: {round1Kept} of {section.lines.length} · Round 2: {keptNow} of {results.length}
            </div>
          )}

          {section.lines.map((line) => {
            const r = results?.find((item) => item.lineId === line.id);
            const live = liveStates[line.id];
            const lock = r?.lock ?? live?.lock;
            const label = r?.label ?? live?.label;
            if (!label && !showSection) return null;

            const badgeColor = lock
              ? '#ef4444'
              : label === 'ink'
                ? '#22c55e'
                : label === 'amber'
                  ? '#f59e0b'
                  : '#94a3b8';
            const badgeText = lock
              ? 'Locked'
              : label === 'ink'
                ? 'Kept'
                : label === 'amber'
                  ? 'Partly'
                  : 'Missed';

            return (
              <div
                key={line.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `1px solid ${badgeColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800, color: badgeColor, textTransform: 'uppercase' }}>
                    {badgeText}
                  </span>
                </div>
                {(results || showSection) && (
                  <div style={{ fontSize: '15px', lineHeight: 1.45 }}>{line.text}</div>
                )}
                {lock && (
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#fca5a5' }}>
                    {lock.kind === 'number'
                      ? `You said ${lock.said}. The line says ${lock.text}.`
                      : 'Quote lock: that quote is not in the text.'}
                  </div>
                )}
                {r?.evidence && (
                  <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)' }}>
                    Evidence: “{r.evidence}”
                  </div>
                )}
              </div>
            );
          })}

          {/* Forecast block (S3) */}
          {forecast && (
            <div className="kbj-card" style={{ padding: '12px 14px', marginTop: '6px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase' }}>
                Prediction · Come back and check
              </div>
              <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
                {forecast.nowLines} of {forecast.totalLines} lines now · about {forecast.weekLines} in a week · about {forecast.monthLines} in a month
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '14px', lineHeight: 1.45 }}>{forecast.sentence}</p>
            </div>
          )}

          {results && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
              {keptNow < results.length && round === 1 && (
                <button
                  type="button"
                  className="kbj-btn"
                  style={{ flex: 1, minHeight: '44px' }}
                  onClick={startRound2}
                >
                  Try the {results.length - keptNow} you missed
                </button>
              )}
              <button
                type="button"
                className="kbj-btn kbj-btn--secondary"
                style={{ minHeight: '44px' }}
                onClick={() => setShowSection((s) => !s)}
              >
                {showSection ? 'Hide section' : 'Show the section'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
