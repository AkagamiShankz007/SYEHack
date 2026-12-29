import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { SUPPORTED_UI_LANGS, VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { registerActiveAudio, registerAudioStopListener } from '../lib/audioControl.ts';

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

interface PlayProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
}

const LIES_CAUGHT_KEY = 'kb_lies_caught_v1';

export function Play({ lang, onChangeLang }: PlayProps) {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [bookId, setBookId] = useState('sample-indian-railways-dates');
  const [lie, setLie] = useState<LiePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [playState, setPlayState] = useState<'stopped' | 'playing' | 'paused'>('stopped');
  const [audioBusy, setAudioBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedSummary, setTranslatedSummary] = useState<string | null>(null);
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

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unregisterAudioRef = useRef<(() => void) | null>(null);
  const cancelTokenRef = useRef(0);
  const translationCacheRef = useRef<Map<string, string>>(new Map());

  const displaySummary = translatedSummary ?? lie?.summary ?? '';

  function stopPlayback() {
    cancelTokenRef.current += 1;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = '';
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (unregisterAudioRef.current) {
      unregisterAudioRef.current();
      unregisterAudioRef.current = null;
    }
    setPlayState('stopped');
    setAudioBusy(false);
  }

  useEffect(() => {
    const unregisterStop = registerAudioStopListener(() => {
      stopPlayback();
    });
    return () => {
      unregisterStop();
      stopPlayback();
    };
  }, []);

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

  async function translateSummaryForLang(targetLang: UiLang, currentLie: LiePayload): Promise<string> {
    if (targetLang === 'en') {
      setTranslatedSummary(null);
      return currentLie.summary;
    }
    const cacheKey = `${currentLie.bookId}:${currentLie.sectionId}:${currentLie.summary.slice(0, 32)}:${targetLang}`;
    const cached = translationCacheRef.current.get(cacheKey);
    if (cached) {
      setTranslatedSummary(cached);
      return cached;
    }
    setTranslating(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: currentLie.summary, targetLang }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { translated?: string };
      const out = data.translated?.trim() ? data.translated.trim() : currentLie.summary;
      translationCacheRef.current.set(cacheKey, out);
      setTranslatedSummary(out);
      return out;
    } catch {
      setTranslatedSummary(null);
      setError(`Could not translate to ${VOICE_PROFILES[targetLang].label} right now. Playing original text.`);
      return currentLie.summary;
    } finally {
      setTranslating(false);
    }
  }

  async function loadLie(targetBookId: string, fresh = false) {
    stopPlayback();
    setLoading(true);
    setError(null);
    setVerdict(null);
    setCorrection('');
    setTranslatedSummary(null);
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
        if (lang !== 'en') {
          void translateSummaryForLang(lang, data);
        }
      }
    } catch {
      setError('Server unreachable.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLie(bookId, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  async function speakSummary(textOverride?: string, langOverride?: UiLang) {
    if (!lie) return;
    const text = (textOverride ?? displaySummary).trim();
    const activeLang = langOverride ?? lang;
    if (!text) return;

    stopPlayback();
    const token = cancelTokenRef.current + 1;
    cancelTokenRef.current = token;
    setAudioBusy(true);
    setPlayState('playing');
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/api/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          lang: activeLang,
          speaker: VOICE_PROFILES[activeLang].bulbulVoiceId,
        }),
      });
      if (cancelTokenRef.current !== token) return;
      if (!res.ok) {
        setError('Voice playback unavailable right now.');
        setPlayState('stopped');
        setAudioBusy(false);
        return;
      }
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (cancelTokenRef.current !== token) return;
      setAudioBusy(false);

      if (!data.audioBase64) {
        setError('Voice playback unavailable right now.');
        setPlayState('stopped');
        return;
      }

      const url = `data:${data.mimeType ?? 'audio/mpeg'};base64,${data.audioBase64}`;
      const audio = new Audio(url);
      if (cancelTokenRef.current !== token) {
        audio.src = '';
        return;
      }
      audioRef.current = audio;
      unregisterAudioRef.current = registerActiveAudio(audio);
      audio.onended = () => {
        if (cancelTokenRef.current === token) stopPlayback();
      };
      audio.onerror = () => {
        if (cancelTokenRef.current === token) {
          setError('Voice playback unavailable right now.');
          stopPlayback();
        }
      };
      await audio.play();
    } catch {
      if (cancelTokenRef.current === token) {
        setError('Voice playback unavailable right now.');
        stopPlayback();
      }
    }
  }

  function handlePauseResume() {
    if (playState === 'playing' && audioRef.current) {
      audioRef.current.pause();
      setPlayState('paused');
    } else if (playState === 'paused') {
      if (audioRef.current && audioRef.current.paused && !audioRef.current.ended) {
        setPlayState('playing');
        void audioRef.current.play().catch(() => {
          setError('Tap Listen again to play.');
          stopPlayback();
        });
      } else {
        void speakSummary();
      }
    }
  }

  async function handleVoiceChange(nextLang: UiLang) {
    if (nextLang === lang) return;
    stopPlayback();
    onChangeLang(nextLang);
    if (!lie) return;
    const translated = await translateSummaryForLang(nextLang, lie);
    await speakSummary(translated, nextLang);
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
            <span>
              {lie.sectionTitle}
              {lang !== 'en' && translatedSummary ? ` · ${VOICE_PROFILES[lang].label}` : ''}
            </span>
            <span>{lie.source === '105b' ? 'Sarvam 105B' : 'Template'} · AI voice</span>
          </div>

          <p style={{ margin: 0, fontSize: '17px', lineHeight: 1.55 }}>{displaySummary}</p>

          {/* Reader-matching Listen / Pause / Resume / Stop + Voice Selector */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            {playState === 'stopped' ? (
              <button
                type="button"
                className="kbj-btn kbj-btn--ink"
                style={{ minHeight: '48px', fontSize: '15px', flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                disabled={translating}
                onClick={() => void speakSummary()}
              >
                {translating ? (
                  'Translating…'
                ) : (
                  <>
                    <Icon name="volume-2" size={18} /> Listen
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="kbj-btn kbj-btn--amber"
                  style={{ minHeight: '48px', fontSize: '15px', flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  onClick={handlePauseResume}
                  disabled={audioBusy}
                >
                  {audioBusy ? (
                    'Loading voice…'
                  ) : playState === 'paused' ? (
                    <>
                      <Icon name="play" size={16} /> Resume
                    </>
                  ) : (
                    <>
                      <Icon name="pause" size={16} /> Pause
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="kbj-btn kbj-btn--danger"
                  style={{ minHeight: '48px', fontSize: '15px', width: 'auto', padding: '0 14px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  onClick={stopPlayback}
                >
                  <Icon name="square" size={15} /> Stop
                </button>
              </>
            )}

            <select
              id="kb-play-voice"
              name="playVoice"
              className="kbj-voice-select"
              aria-label="Choose narrator voice and language"
              value={lang}
              disabled={translating}
              onChange={(e) => void handleVoiceChange(e.target.value as UiLang)}
            >
              {SUPPORTED_UI_LANGS.map((id) => (
                <option key={id} value={id}>
                  {VOICE_PROFILES[id].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            style={{ minHeight: '44px' }}
            onClick={() => void loadLie(bookId, true)}
          >
            Another lie
          </button>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--kb-text-muted)' }}>
              It’s lying. What does the text actually say?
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <button
              type="button"
              className="kbj-btn"
              style={{ minHeight: '48px', fontSize: '15px' }}
              onClick={() => void submitCorrection(false)}
              disabled={!correction.trim()}
            >
              It’s lying
            </button>
            <button
              type="button"
              className="kbj-btn kbj-btn--secondary"
              style={{ minHeight: '48px', fontSize: '15px' }}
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
