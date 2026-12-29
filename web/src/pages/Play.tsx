import { useEffect, useState } from 'react';
import { API_BASE } from '../lib/apiBase.ts';

interface BookSummary {
  bookId: string;
  title: string;
  lang: string;
  lineCount: number;
}

interface LiePayload {
  bookId: string;
  sectionId: string;
  sectionTitle: string;
  summary: string;
  source: '105b' | 'template';
  requestId?: string;
}

interface VerifyPayload {
  outcome: 'caught' | 'corrected_true' | 'unsupported' | 'give_up';
  wrong: string;
  right: string;
  message: string;
}

const LIES_CAUGHT_KEY = 'kb_lies_caught_v1';

export function Play() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [bookId, setBookId] = useState('sample-indian-railways-dates');
  const [lie, setLie] = useState<LiePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [correction, setCorrection] = useState('');
  const [verdict, setVerdict] = useState<VerifyPayload | null>(null);
  const [caughtCount, setCaughtCount] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(LIES_CAUGHT_KEY) ?? '0') || 0;
    } catch {
      return 0;
    }
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`${API_BASE}/api/books`)
      .then((r) => r.json())
      .then((d: { books?: BookSummary[] }) => {
        if (Array.isArray(d.books) && d.books.length > 0) {
          setBooks(d.books);
        }
      })
      .catch(() => {});
  }, []);

  async function loadLie(targetBookId: string, fresh = false) {
    setLoading(true);
    setError(null);
    setVerdict(null);
    setCorrection('');
    setAudioUrl(null);
    try {
      const res = await fetch(`${API_BASE}/api/lie`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: targetBookId, fresh }),
      });
      if (!res.ok) {
        setError('Could not load a summary for this section.');
        setLie(null);
      } else {
        const data = (await res.json()) as LiePayload;
        setLie(data);
      }
    } catch {
      setError('Server unreachable.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLie(bookId, false);
  }, [bookId]);

  async function listenToLie() {
    if (!lie) return;
    setSpeaking(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: lie.summary,
          lang: 'en',
          speaker: 'rustom_en_suspense',
        }),
      });
      if (!res.ok) {
        setError('Voice playback unavailable right now.');
        return;
      }
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (data.audioBase64) {
        const url = `data:${data.mimeType ?? 'audio/mpeg'};base64,${data.audioBase64}`;
        setAudioUrl(url);
        const audio = new Audio(url);
        await audio.play();
      }
    } catch {
      setError('Voice playback unavailable right now.');
    } finally {
      setSpeaking(false);
    }
  }

  async function submitCorrection(giveUp = false) {
    if (!lie) return;
    if (!giveUp && !correction.trim()) return;
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/lie/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: lie.bookId,
          sectionId: lie.sectionId,
          correction: correction.trim(),
          giveUp,
        }),
      });
      const data = (await res.json()) as VerifyPayload;
      setVerdict(data);
      if (data.outcome === 'caught') {
        const next = caughtCount + 1;
        setCaughtCount(next);
        try {
          localStorage.setItem(LIES_CAUGHT_KEY, String(next));
        } catch {
          // ignore
        }
      }
    } catch {
      setError('Could not verify your correction right now.');
    }
  }

  return (
    <section className="kbj-screen" style={{ paddingBottom: '96px', gap: '14px' }}>
      <div className="kbj-card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>Catch the lie</h1>
          <span className="kbj-pill" style={{ fontSize: '12px', fontWeight: 700 }}>
            {caughtCount} caught
          </span>
        </div>
        <p style={{ margin: '6px 0 0', fontSize: '15px', color: 'var(--kb-text-muted)' }}>
          The book tells you what happened with one factual error. Spot it and correct it.
        </p>

        {books.length > 0 && (
          <select
            className="kbj-input"
            style={{ marginTop: '12px', minHeight: '44px' }}
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            aria-label="Choose a sample book"
          >
            {books.map((b) => (
              <option key={b.bookId} value={b.bookId}>
                {b.title} ({b.lineCount} lines)
              </option>
            ))}
          </select>
        )}
      </div>

      {loading && (
        <div className="kbj-card" style={{ padding: '16px', fontSize: '15px' }}>
          Preparing summary…
        </div>
      )}

      {error && (
        <div className="kbj-card" style={{ padding: '14px', borderColor: '#ef4444', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      {lie && !loading && (
        <div className="kbj-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: 'var(--kb-text-muted)' }}>
            <span>{lie.sectionTitle}</span>
            <span>{lie.source === '105b' ? 'Sarvam 105B' : 'Template'} · AI voice</span>
          </div>

          <p style={{ margin: 0, fontSize: '17px', lineHeight: 1.55 }}>{lie.summary}</p>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="kbj-btn"
              style={{ flex: 1, minHeight: '44px' }}
              onClick={listenToLie}
              disabled={speaking}
            >
              {speaking ? 'Loading voice…' : audioUrl ? 'Play again' : 'Listen'}
            </button>
            <button
              type="button"
              className="kbj-btn kbj-btn--secondary"
              style={{ minHeight: '44px' }}
              onClick={() => void loadLie(bookId, true)}
            >
              Another lie
            </button>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--kb-text-muted)' }}>
              It’s lying — what does the text actually say?
            </span>
            <textarea
              className="kbj-input"
              rows={3}
              style={{ fontSize: '15px', minHeight: '84px' }}
              placeholder="Write the correction…"
              value={correction}
              onChange={(e) => setCorrection(e.target.value)}
            />
          </label>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="kbj-btn"
              style={{ flex: 1, minHeight: '44px' }}
              onClick={() => void submitCorrection(false)}
              disabled={!correction.trim()}
            >
              It’s lying
            </button>
            <button
              type="button"
              className="kbj-btn kbj-btn--secondary"
              style={{ minHeight: '44px' }}
              onClick={() => void submitCorrection(true)}
            >
              Give up
            </button>
          </div>

          {verdict && (
            <div
              className="kbj-card"
              style={{
                padding: '12px 14px',
                borderColor: verdict.outcome === 'caught' ? '#22c55e' : verdict.outcome === 'give_up' ? '#60a5fa' : '#f59e0b',
              }}
            >
              <strong style={{ fontSize: '15px' }}>{verdict.message}</strong>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
