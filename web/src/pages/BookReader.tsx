import { Icon } from '../components/Icon.tsx';
import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../lib/apiBase.ts';
import { registerActiveAudio, registerAudioStopListener } from '../lib/audioControl.ts';
import { buildChaptersFromActiveBook, type JourneyNode } from '../lib/journeyProgress.ts';
import { acquireWakeLock, releaseWakeLock } from '../lib/wakeLock.ts';
import { SUPPORTED_UI_LANGS, VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';

interface BookReaderProps {
  lang: UiLang;
  initialPartIdx?: number;
  onChangeLang: (lang: UiLang) => void;
  onQuizSection: (bookId: string, bookTitle: string, node: JourneyNode) => void;
  onGoBooks: () => void;
}

/**
 * Full comfortable Book Reader:
 * - Big serif typography
 * - Voice & language selector right inside the Reader (translates the whole text via Mayura and speaks immediately)
 * - Line-by-line Bulbul v4 Listen with Pause / Resume / Stop
 * - Moving visual pointer highlighting & scrolling to the active line being read
 * - Big "Finished reading, so quiz me!" button at the bottom
 */
export function BookReader({ lang, initialPartIdx = 0, onChangeLang, onQuizSection, onGoBooks }: BookReaderProps) {
  const { bookId, bookTitle, chapters } = buildChaptersFromActiveBook();
  const [partIdx, setPartIdx] = useState(initialPartIdx);
  const [playState, setPlayState] = useState<'stopped' | 'playing' | 'paused'>('stopped');
  const [activeLineIdx, setActiveLineIdx] = useState<number | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unregisterAudioRef = useRef<(() => void) | null>(null);
  const playStateRef = useRef<'stopped' | 'playing' | 'paused'>('stopped');
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const cancelTokenRef = useRef(0);
  const translationCacheRef = useRef<Map<string, string[]>>(new Map());
  const audioPrefetchRef = useRef<Map<string, Promise<{ audioBase64: string; mimeType: string } | null>>>(new Map());

  useEffect(() => {
    setPartIdx(initialPartIdx);
  }, [initialPartIdx, bookId]);

  useEffect(() => {
    // Keep the phone screen awake while reading or listening.
    void acquireWakeLock();
    return () => {
      releaseWakeLock();
    };
  }, []);

  const safeIdx = Math.min(partIdx, Math.max(0, chapters.length - 1));
  const current = chapters[safeIdx];
  const displayLines = current
    ? current.lines.map((line, i) => translatedLines?.[i] ?? line.text)
    : [];

  playStateRef.current = playState;

  function stopPlayback() {
    cancelTokenRef.current += 1;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = '';
      } catch {
        // Ignore teardown errors.
      }
      audioRef.current = null;
    }
    if (unregisterAudioRef.current) {
      unregisterAudioRef.current();
      unregisterAudioRef.current = null;
    }
    setPlayState('stopped');
    setAudioBusy(false);
    setActiveLineIdx(null);
  }

  useEffect(() => {
    const unregisterStop = registerAudioStopListener(() => {
      stopPlayback();
    });
    return () => {
      unregisterStop();
      cancelTokenRef.current += 1;
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
          audioRef.current.src = '';
        } catch {
          // Ignore.
        }
        audioRef.current = null;
      }
      if (unregisterAudioRef.current) {
        unregisterAudioRef.current();
        unregisterAudioRef.current = null;
      }
    };
  }, []);

  // Load cached translation when switching chapters if a non-English voice is selected.
  useEffect(() => {
    if (!current) return;
    if (lang === 'en') {
      setTranslatedLines(null);
      return;
    }
    const cacheKey = `${current.id}:${lang}`;
    const cached = translationCacheRef.current.get(cacheKey);
    setTranslatedLines(cached ?? null);
  }, [current?.id, lang]);

  useEffect(() => {
    if (activeLineIdx !== null) {
      const el = lineRefs.current[activeLineIdx];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIdx]);

  async function translateChapterForLang(targetLang: UiLang, node: JourneyNode): Promise<string[]> {
    const originals = node.lines.map((l) => l.text);
    if (targetLang === 'en') {
      setTranslatedLines(null);
      return originals;
    }

    const cacheKey = `${node.id}:${targetLang}`;
    const cached = translationCacheRef.current.get(cacheKey);
    if (cached && cached.length === originals.length) {
      setTranslatedLines(cached);
      return cached;
    }

    setTranslating(true);
    setAudioNote(`Translating to ${VOICE_PROFILES[targetLang].label}…`);
    try {
      const results = await Promise.all(
        originals.map(async (text) => {
          if (!text.trim()) return text;
          const res = await fetch(`${API_BASE}/api/translate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, targetLang }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as { translated?: string };
          return data.translated?.trim() ? data.translated.trim() : text;
        }),
      );
      translationCacheRef.current.set(cacheKey, results);
      setTranslatedLines(results);
      setAudioNote(null);
      return results;
    } catch {
      setAudioNote(`Could not translate to ${VOICE_PROFILES[targetLang].label} right now, so reading the original text.`);
      setTranslatedLines(null);
      return originals;
    } finally {
      setTranslating(false);
    }
  }

  async function speakFromLine(startIdx: number, linesOverride?: string[], langOverride?: UiLang) {
    if (!current || current.lines.length === 0) return;
    const activeLang = langOverride ?? lang;
    const linesToRead = linesOverride ?? displayLines;
    const token = cancelTokenRef.current + 1;
    cancelTokenRef.current = token;
    setAudioNote(null);
    setPlayState('playing');
    playStateRef.current = 'playing';

    const fetchLineAudio = (text: string, targetLang: UiLang) => {
      const key = `${targetLang}:${VOICE_PROFILES[targetLang].bulbulVoiceId}:${text}`;
      const existing = audioPrefetchRef.current.get(key);
      if (existing) return existing;
      const promise = fetch(`${API_BASE}/api/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          lang: targetLang,
          speaker: VOICE_PROFILES[targetLang].bulbulVoiceId,
        }),
      })
        .then(async (res) => {
          const data = (await res.json().catch(() => ({}))) as {
            audioBase64?: string;
            mimeType?: string;
          };
          if (!res.ok || !data.audioBase64) return null;
          return { audioBase64: data.audioBase64, mimeType: data.mimeType ?? 'audio/mpeg' };
        })
        .catch(() => null);
      audioPrefetchRef.current.set(key, promise);
      return promise;
    };

    for (let i = startIdx; i < linesToRead.length; i += 1) {
      if (cancelTokenRef.current !== token) return;
      const text = linesToRead[i];
      if (!text || !text.trim()) continue;

      setActiveLineIdx(i);
      setAudioBusy(true);

      // Start prefetching the NEXT line right away so playback stays gapless.
      let nextIdx = i + 1;
      while (nextIdx < linesToRead.length && !linesToRead[nextIdx]?.trim()) nextIdx += 1;
      if (nextIdx < linesToRead.length) {
        void fetchLineAudio(linesToRead[nextIdx], activeLang);
      }

      try {
        const audioData = await fetchLineAudio(text, activeLang);
        if (cancelTokenRef.current !== token) return;
        setAudioBusy(false);

        if (!audioData) {
          setAudioNote('Voice is taking a break, so tap any line to read along.');
          setPlayState('stopped');
          return;
        }

        const audio = new Audio(`data:${audioData.mimeType};base64,${audioData.audioBase64}`);
        if (cancelTokenRef.current !== token) {
          audio.src = '';
          return;
        }
        audioRef.current = audio;
        unregisterAudioRef.current = registerActiveAudio(audio);

        await new Promise<void>((resolve) => {
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          audio.play().catch(() => {
            setAudioNote('Browser blocked autoplay, so tap Listen again.');
            resolve();
          });
        });

        // Wait cleanly if user paused mid-line.
        while ((playStateRef.current as 'stopped' | 'playing' | 'paused') === 'paused' && cancelTokenRef.current === token) {
          await new Promise((r) => setTimeout(r, 120));
        }

        if (cancelTokenRef.current !== token) return;
      } catch {
        setAudioBusy(false);
        setAudioNote('Audio is offline right now.');
        setPlayState('stopped');
        return;
      }
    }

    if (cancelTokenRef.current === token) {
      setPlayState('stopped');
      setActiveLineIdx(null);
      audioRef.current = null;
    }
  }

  async function handleVoiceChange(nextLang: UiLang) {
    if (!current || nextLang === lang) return;
    stopPlayback();
    onChangeLang(nextLang);
    const linesForVoice = await translateChapterForLang(nextLang, current);
    await speakFromLine(0, linesForVoice, nextLang);
  }

  function handlePauseResume() {
    if (playState === 'playing') {
      playStateRef.current = 'paused';
      setPlayState('paused');
      if (audioRef.current) {
        audioRef.current.pause();
      }
    } else if (playState === 'paused') {
      playStateRef.current = 'playing';
      setPlayState('playing');
      if (audioRef.current && audioRef.current.paused && audioRef.current.currentTime > 0 && !audioRef.current.ended) {
        audioRef.current.play().catch(() => {});
      } else {
        void speakFromLine(activeLineIdx ?? 0);
      }
    }
  }

  if (!current) {
    return (
      <div className="kbj-screen">
        <div className="kbj-card" style={{ textAlign: 'center', padding: '32px 18px' }}>
          <div><Icon name="library" size={42} /></div>
          <h2>No book open yet</h2>
          <button type="button" className="kbj-btn" onClick={onGoBooks}>
            Pick a book
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="kbj-screen">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Full Reader
          </div>
          <h1 style={{ margin: '2px 0 0', fontFamily: 'var(--kb-font-serif)', fontSize: '21px' }}>
            {bookTitle}
          </h1>
        </div>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ width: 'auto', minHeight: '42px', padding: '6px 14px', fontSize: '13px' }}
          onClick={() => {
            stopPlayback();
            onGoBooks();
          }}
        >
          Books
        </button>
      </div>

      {chapters.length > 1 ? (
        <div className="kbj-chip-row">
          {chapters.map((node, idx) => (
            <button
              key={node.id}
              type="button"
              className={`kbj-chip ${idx === safeIdx ? 'kbj-chip--selected' : ''}`}
              onClick={() => {
                stopPlayback();
                setPartIdx(idx);
              }}
            >
              {node.title}
            </button>
          ))}
        </div>
      ) : null}

      {/* Clean Listen / Pause / Resume / Stop + Voice Selector */}
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        {playState === 'stopped' ? (
          <button
            type="button"
            className="kbj-btn kbj-btn--ink"
            style={{ minHeight: '48px', fontSize: '15px', flex: 1 }}
            disabled={translating}
            onClick={() => void speakFromLine(activeLineIdx ?? 0)}
          >
            {translating ? 'Translating…' : <><Icon name="volume-2" size={16} /> Listen</>}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="kbj-btn kbj-btn--amber"
              style={{ minHeight: '48px', fontSize: '15px', flex: 1 }}
              onClick={handlePauseResume}
            >
              {playState === 'paused' ? <><Icon name="play" size={16} /> Resume</> : <><Icon name="pause" size={16} /> Pause</>}
            </button>
            <button
              type="button"
              className="kbj-btn kbj-btn--danger"
              style={{ minHeight: '48px', fontSize: '15px', width: 'auto', padding: '0 14px' }}
              onClick={stopPlayback}
            >
              <Icon name="square" size={16} /> Stop
            </button>
          </>
        )}

        <select
          id="kb-reader-voice"
          name="readerVoice"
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

      {audioBusy && !translating ? (
        <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', textAlign: 'center', fontWeight: 700 }}>
          Loading {VOICE_PROFILES[lang].label} voice for line {(activeLineIdx ?? 0) + 1}…
        </div>
      ) : null}

      {audioNote ? (
        <div style={{ fontSize: '14px', color: 'var(--kb-text-secondary)', textAlign: 'center' }}>
          {audioNote}
        </div>
      ) : null}

      {/* Reading Page with Live Pointer */}
      <article className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px' }}>
        <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--kb-text-muted)', marginBottom: '4px' }}>
          {current.chapter}
          {lang !== 'en' && translatedLines ? ` · ${VOICE_PROFILES[lang].label}` : ''}
        </div>
        {displayLines.map((lineText, idx) => {
          const isPointer = activeLineIdx === idx;
          return (
            <div
              key={current.lines[idx].id}
              ref={(el) => {
                lineRefs.current[idx] = el;
              }}
              role="button"
              tabIndex={0}
              onClick={() => {
                stopPlayback();
                setActiveLineIdx(idx);
                void speakFromLine(idx);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  stopPlayback();
                  setActiveLineIdx(idx);
                  void speakFromLine(idx);
                }
              }}
              aria-current={isPointer ? 'location' : undefined}
              className={`kbj-line ${isPointer ? 'kbj-line--reading' : ''}`}
            >
              {isPointer ? (
                <span className="kbj-pointer" aria-label="Reading here">
                  ▸
                </span>
              ) : null}
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--kb-font-serif)',
                  fontSize: '19px',
                  lineHeight: 1.65,
                }}
              >
                {lineText}
              </p>
            </div>
          );
        })}
      </article>

      <button
        type="button"
        className="kbj-btn"
        onClick={() => {
          stopPlayback();
          onQuizSection(bookId, bookTitle, current);
        }}
      >
        <Icon name="sparkles" size={16} /> Finished reading, so quiz me!
      </button>

      {chapters.length > 1 ? (
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            disabled={safeIdx === 0}
            onClick={() => {
              stopPlayback();
              setPartIdx((i) => Math.max(0, i - 1));
            }}
          >
            ← Prev
          </button>
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            disabled={safeIdx >= chapters.length - 1}
            onClick={() => {
              stopPlayback();
              setPartIdx((i) => Math.min(chapters.length - 1, i + 1));
            }}
          >
            Next →
          </button>
        </div>
      ) : null}
    </div>
  );
}
