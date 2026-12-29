import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { API_BASE } from '../lib/apiBase.ts';
import { getActiveBook } from '../lib/activeBook.ts';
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

function cleanBlurToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]/gi, '');
}

function stemBlurWord(w: string): string {
  if (w.length <= 3) return w;
  return w
    .replace(/(ing|edly|ingly|ment|ness|tion|sion)$/, '')
    .replace(/(ies)$/, 'y')
    .replace(/(ed|es|er|ly|s)$/, '');
}

function buildSpokenTokenSet(text: string): { tokens: Set<string>; stems: Set<string> } {
  const tokens = new Set<string>();
  const stems = new Set<string>();
  for (const raw of text.split(/\s+/)) {
    const clean = cleanBlurToken(raw);
    if (!clean) continue;
    tokens.add(clean);
    const stem = stemBlurWord(clean);
    if (stem) stems.add(stem);
  }
  return { tokens, stems };
}

function isWordRevealedByTranscript(word: string, spoken: { tokens: Set<string>; stems: Set<string> }): boolean {
  const clean = cleanBlurToken(word);
  if (!clean) return false;
  if (spoken.tokens.has(clean)) return true;
  const stem = stemBlurWord(clean);
  if (stem.length >= 3 && spoken.stems.has(stem)) return true;
  if (clean.length >= 5) {
    const prefix = clean.slice(0, 4);
    for (const tok of spoken.tokens) {
      if (tok.length >= 4 && tok.startsWith(prefix)) return true;
    }
  }
  return false;
}

const HINT_STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too',
  'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'been', 'good', 'some',
  'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'more',
  'only', 'over', 'such', 'take', 'than', 'them', 'well', 'were', 'what', 'into', 'then',
  'about', 'after', 'could', 'other', 'their', 'there', 'these', 'would', 'which', 'while',
]);

function stripMarkdown(raw: string): string {
  return raw.replace(/^#+\s*/g, '').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
}

function buildSmartHint(lineText: string, idx: number): string {
  const cleaned = stripMarkdown(lineText);
  const scored = new Map<string, { display: string; score: number }>();
  cleaned.split(/\s+/).forEach((rw, pos) => {
    const plain = rw.replace(/^[^a-zA-Z0-9\u0900-\u0D7F]+|[^a-zA-Z0-9\u0900-\u0D7F]+$/g, '');
    const lower = plain.toLowerCase();
    if (!lower || lower.length < 4 || HINT_STOP_WORDS.has(lower)) return;
    const isNum = /\d/.test(plain);
    const isProper = pos > 0 && plain[0] === plain[0].toUpperCase() && plain[0] !== plain[0].toLowerCase();
    const score = (isNum ? 4 : 0) + (isProper ? 2.5 : 0) + Math.min(2, plain.length / 5);
    const prev = scored.get(lower);
    if (!prev || score > prev.score) scored.set(lower, { display: isNum || isProper ? plain : lower, score });
  });
  const keys = [...scored.values()].sort((a, b) => b.score - a.score).slice(0, 2).map((k) => k.display);
  if (keys.length >= 2) {
    const templates = [
      `Think about the part with ${keys[0]} and ${keys[1]}.`,
      `What happened involving ${keys[0]} and ${keys[1]}?`,
      `Recall the detail about ${keys[0]} and ${keys[1]}.`,
    ];
    return templates[idx % templates.length];
  }
  if (keys.length === 1) return `Think about what happened with ${keys[0]}.`;
  return 'Recall the very next thing that happened in this part.';
}

export function ReturnStory() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [bookId, setBookId] = useState(() => getActiveBook()?.bookId ?? 'sample-indian-railways-dates');
  const [book, setBook] = useState<BookDetail | null>(null);
  const [sectionIdx, setSectionIdx] = useState(0);

  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [marking, setMarking] = useState(false);
  const [round, setRound] = useState<1 | 2>(1);
  const [round1Kept, setRound1Kept] = useState<number | null>(null);
  const [showSection, setShowSection] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const hintCountRef = useRef(0);

  const [liveStates, setLiveStates] = useState<Record<string, LiveRowState>>({});
  const [results, setResults] = useState<MarkRow[] | null>(null);
  const [mishearings, setMishearings] = useState<MishearingChip[]>([]);
  const [forecast, setForecast] = useState<ForecastBlock | null>(null);
  const [modeUsed, setModeUsed] = useState<string>('');
  const [attemptMs, setAttemptMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicController | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const baseTranscriptRef = useRef('');

  useEffect(() => {
    void fetch(`${API_BASE}/api/books`)
      .then((r) => r.json())
      .then((d: { books?: BookSummary[] }) => {
        if (Array.isArray(d.books) && d.books.length > 0) {
          setBooks(d.books);
          setBookId((currentId) => {
            if (d.books!.some((b) => b.bookId === currentId)) return currentId;
            return d.books![0].bookId;
          });
        }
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
          setHintText(null);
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
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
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
    baseTranscriptRef.current = transcript.trim();

    // Start live browser speech recognition in parallel when available so words appear immediately
    // and unblur the story in real time even before Saaras WS sends its final transcript.
    let startedLiveRec = false;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = book?.lang === 'hi' ? 'hi-IN' : book?.lang === 'kn' ? 'kn-IN' : 'en-IN';
        rec.onresult = (ev) => {
          let spoken = '';
          for (let i = 0; i < ev.results.length; i += 1) {
            spoken += `${ev.results[i][0].transcript} `;
          }
          const merged = [baseTranscriptRef.current, spoken.trim()].filter(Boolean).join(' ');
          if (merged) setTranscript(merged);
        };
        rec.onerror = () => {};
        rec.start();
        speechRecRef.current = rec;
        startedLiveRec = true;
      } catch {
        startedLiveRec = false;
      }
    }

    try {
      const ws = await openSessionSocket();
      const handle = await startMicCapture({
        onChunk: (chunkB64) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'audio_input', audio: chunkB64 }));
          }
        },
        onError: () => {
          if (!startedLiveRec) {
            cleanupMedia();
            setError('Microphone is blocked, so type instead.');
          }
        },
      });
      micRef.current = handle;
      setListening(true);
    } catch {
      if (startedLiveRec) {
        setListening(true);
      } else {
        cleanupMedia();
        setError('Microphone is blocked, so type instead.');
      }
    }
  }

  function stopAndMarkVoice() {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (micRef.current) {
      micRef.current.stop();
      micRef.current = null;
    }
    setListening(false);
    setMarking(true);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      if (transcript.trim()) {
        wsRef.current.send(JSON.stringify({ event: 'text', text: transcript.trim() }));
      } else {
        wsRef.current.send(JSON.stringify({ event: 'speech_end' }));
      }
    } else if (transcript.trim()) {
      void markTyped();
    } else {
      setMarking(false);
      setError('No speech detected — try speaking closer to the mic or type below.');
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
    const escaped = chip.heard.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const corrected = transcript.replace(new RegExp(escaped, 'gi'), chip.token);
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
    setHintText(null);
    setError(null);
  }

  async function requestHint() {
    if (!section || !book) return;
    const nextHidden =
      activeLines.find((l) => {
        const finalRow = results?.find((r) => r.lineId === l.id);
        const liveRow = liveStates[l.id];
        const label = finalRow?.label ?? liveRow?.label;
        const lock = finalRow?.lock ?? liveRow?.lock;
        return !((label === 'ink' || label === 'amber') && !lock);
      }) ?? activeLines[0];

    if (!nextHidden) return;
    const cleanText = stripMarkdown(nextHidden.text);
    const localHint = buildSmartHint(cleanText, hintCountRef.current);
    hintCountRef.current += 1;

    setHintLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId: nextHidden.id,
          bookId: book.bookId,
          text: cleanText,
          stallMs: 5200,
          sessionId: `${getDeviceId()}-${book.bookId}`,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { payload?: { text?: string; caption?: string } };
        const serverHint = stripMarkdown(data.payload?.text ?? data.payload?.caption ?? '');
        if (serverHint && serverHint.length >= 6 && !serverHint.toLowerCase().startsWith(cleanText.toLowerCase().slice(0, 18))) {
          setHintText(serverHint);
          setHintLoading(false);
          return;
        }
      }
    } catch {
      // Fall back to clean local concept hint.
    }
    setHintText(localHint);
    setHintLoading(false);
  }

  const keptNow = results ? results.filter((r) => r.label === 'ink' && !r.lock).length : 0;
  const liveResolvedCount = Object.values(liveStates).filter((s) => s.label === 'ink' && !s.lock).length;
  const spokenIndex = buildSpokenTokenSet(transcript);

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

      {/* Blurred story preview: words smoothly unblur as you speak or type */}
      {section && activeLines.length > 0 && (
        <div className="kbj-story-box" aria-label="Blurred passage that reveals as you recall">
          <div style={{ fontSize: '12px', fontFamily: 'var(--kb-font-sans)', fontWeight: 800, color: 'var(--kb-text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {section.title}
          </div>
          {activeLines.map((line) => {
            const finalRow = results?.find((item) => item.lineId === line.id);
            const liveRow = liveStates[line.id];
            const lock = finalRow?.lock ?? liveRow?.lock;
            const label = finalRow?.label ?? liveRow?.label;
            const fullReveal = showSection || ((label === 'ink' || label === 'amber') && !lock);
            const words = line.text.split(/\s+/).filter(Boolean);

            return (
              <p key={line.id} className="kbj-story-sentence">
                {words.map((word, wIdx) => {
                  const matched = isWordRevealedByTranscript(word, spokenIndex);
                  const isClear = fullReveal || matched;
                  const isFresh = !fullReveal && matched;
                  return (
                    <span key={wIdx}>
                      <span
                        className={`kbj-blur-word ${isClear ? 'kbj-blur-word--clear' : ''} ${isFresh ? 'kbj-blur-word--fresh' : ''}`}
                      >
                        {word}
                      </span>{' '}
                    </span>
                  );
                })}
              </p>
            );
          })}
        </div>
      )}

      <div className="kbj-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <textarea
          className="kbj-input"
          rows={4}
          style={{ fontSize: '15px', minHeight: '100px' }}
          placeholder="Or type what you remember…"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {!listening ? (
            <button
              type="button"
              className="kbj-btn"
              style={{ minHeight: '50px', fontSize: '15px', padding: '10px 12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              onClick={() => void startSpeaking()}
              disabled={marking}
            >
              <Icon name="mic" size={18} /> Speak
            </button>
          ) : (
            <button
              type="button"
              className="kbj-btn kbj-btn--danger"
              style={{ minHeight: '50px', fontSize: '15px', padding: '10px 12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              onClick={stopAndMarkVoice}
            >
              <Icon name="square" size={16} /> I’m done
            </button>
          )}
          <button
            type="button"
            className="kbj-btn kbj-btn--ink"
            style={{ minHeight: '50px', fontSize: '14px', padding: '10px 10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            onClick={() => void markTyped()}
            disabled={!transcript.trim() || marking || listening}
          >
            <Icon name="check-circle-2" size={18} />
            {marking ? 'Marking…' : 'Mark what I said'}
          </button>

          <button
            type="button"
            className="kbj-btn kbj-btn--amber"
            style={{ minHeight: '50px', fontSize: '15px', padding: '10px 12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            disabled={hintLoading || !section}
            onClick={() => void requestHint()}
          >
            <Icon name="bulb" size={18} />
            {hintLoading ? 'Thinking…' : 'Hint'}
          </button>
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            style={{ minHeight: '50px', fontSize: '14px', padding: '10px 10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            onClick={() => {
              setShowSection((s) => !s);
              setHintText(null);
            }}
          >
            <Icon name={showSection ? 'eye-off' : 'eye'} size={18} />
            {showSection ? 'Hide story' : 'Reveal story'}
          </button>
        </div>

        {hintText && (
          <div className="kbj-hint-card" role="status">
            <Icon name="bulb" size={20} />
            <span style={{ flex: 1 }}>{hintText}</span>
            <button
              type="button"
              className="kbj-icon-btn"
              style={{ width: '30px', height: '30px', fontSize: '13px' }}
              aria-label="Close hint"
              onClick={() => setHintText(null)}
            >
              ×
            </button>
          </div>
        )}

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
