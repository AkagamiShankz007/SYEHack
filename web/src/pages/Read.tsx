import { useEffect, useMemo, useRef, useState } from 'react';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState, Toast } from '../components/kit/index.tsx';
import {
  SUPPORTED_UI_LANGS,
  VOICE_PROFILES,
  switchLanguageAndVoice,
  type UiLang,
} from '../i18n/catalogue.ts';
import { getActiveBook, setActiveBook } from '../lib/activeBook.ts';

import { API_BASE } from '../lib/apiBase.ts';

interface BookMeta {
  bookId: string;
  title: string;
  lineCount: number;
  source: string;
}

/**
 * F9 Reader View — reads the active ingested/captured book (or any book from
 * /api/intake/books) with live Bulbul v4 audio playback via POST /api/audio and
 * honest fallback to local line highlighting when TTS is unavailable.
 */
export function Read() {
  const initialActive = getActiveBook();
  const [bookTitle, setBookTitle] = useState(initialActive?.title ?? 'Fixture Book');
  const [bookId, setBookId] = useState(initialActive?.bookId ?? FIXTURE_BOOK_ID);
  const [lines, setLines] = useState<BookLine[]>(initialActive?.lines ?? FIXTURE_LINES);
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [lang, setLang] = useState<UiLang>('en');
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'live' | 'fallback'>('idle');
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [hinglishOn, setHinglishOn] = useState(false);
  const [hinglishCache, setHinglishCache] = useState<Record<string, string>>({});
  const [hinglishNote, setHinglishNote] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const chapters = useMemo(() => [...new Set(lines.map((l) => l.chapter))], [lines]);
  const activeLine = lines[activeIndex];
  const voice = VOICE_PROFILES[lang];

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  }

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/intake/books`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { books?: BookMeta[] } | null) => {
        if (active && data?.books) {
          setBooks(data.books);
        }
      })
      .catch(() => {
        // Offline / server down: keep showing active/fixture book cleanly.
      });
    return () => {
      active = false;
    };
  }, []);

  async function selectBook(nextBookId: string) {
    stopAudio();
    setPlaying(false);
    if (nextBookId === FIXTURE_BOOK_ID && !books.some((b) => b.bookId === FIXTURE_BOOK_ID)) {
      setBookId(FIXTURE_BOOK_ID);
      setBookTitle('Fixture Book');
      setLines(FIXTURE_LINES);
      setActiveIndex(0);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/intake/books/${encodeURIComponent(nextBookId)}`);
      if (!res.ok) {
        showToast('Could not load book from server');
        return;
      }
      const data = (await res.json()) as { bookId: string; title: string; lines: BookLine[] };
      if (Array.isArray(data.lines) && data.lines.length > 0) {
        setBookId(data.bookId);
        setBookTitle(data.title);
        setLines(data.lines);
        setActiveBook({ bookId: data.bookId, title: data.title, lines: data.lines });
        setActiveIndex(0);
        showToast(`Loaded: ${data.title} (${data.lines.length} lines)`);
      }
    } catch {
      showToast('Server unreachable');
    }
  }

  useEffect(() => {
    if (!playing) {
      stopAudio();
      return;
    }
    const text = activeLine?.text?.trim() ?? '';
    if (!text) {
      if (activeIndex < lines.length - 1) setActiveIndex((i) => i + 1);
      else setPlaying(false);
      return;
    }

    let cancelled = false;
    let fallbackTimer: number | null = null;

    function advance() {
      if (cancelled) return;
      setActiveIndex((prev) => {
        if (prev >= lines.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }

    function runFallback(reason: string) {
      if (cancelled) return;
      setAudioStatus('fallback');
      setAudioNote(reason);
      const words = text.split(/\s+/).filter(Boolean).length;
      const durationMs = Math.max(1200, words * 320);
      fallbackTimer = window.setTimeout(advance, durationMs);
    }

    setAudioStatus('loading');
    fetch(`${API_BASE}/api/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        lang,
        speaker: voice.bulbulVoiceId,
      }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
        if (!res.ok || !data.audioBase64) {
          runFallback(data.error ?? 'Bulbul v4 audio unavailable; using local highlight timer.');
          return;
        }
        if (cancelled) return;
        setAudioStatus('live');
        setAudioNote(null);
        const audio = new Audio(`data:${data.mimeType ?? 'audio/wav'};base64,${data.audioBase64}`);
        audioRef.current = audio;
        audio.onended = advance;
        audio.onerror = () => runFallback('Could not decode Bulbul v4 audio; using local highlight timer.');
        await audio.play().catch(() => runFallback('Browser blocked autoplay; click Play again.'));
      })
      .catch(() => {
        runFallback('Audio server unreachable; using local highlight timer.');
      });

    return () => {
      cancelled = true;
      stopAudio();
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    };
  }, [playing, activeIndex, activeLine, lines.length, lang, voice.bulbulVoiceId]);

  async function toggleHinglish() {
    const next = !hinglishOn;
    setHinglishOn(next);
    setHinglishNote(null);
    if (!next || !activeLine) return;
    if (hinglishCache[activeLine.id]) return;
    try {
      const res = await fetch(`${API_BASE}/api/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: activeLine.text, targetLang: 'hinglish', sourceLang: activeLine.lang }),
      });
      const data = (await res.json().catch(() => ({}))) as { translated?: string; error?: string };
      if (!res.ok || !data.translated) {
        setHinglishNote(data.error ?? 'Mayura Hinglish unavailable; showing original text.');
        return;
      }
      setHinglishCache((prev) => ({ ...prev, [activeLine.id]: data.translated as string }));
      showToast('Mayura Hinglish ready');
    } catch {
      setHinglishNote('Translation requires network; showing original text.');
    }
  }

  function jumpToChapter(chapter: string) {
    const idx = lines.findIndex((l) => l.chapter === chapter);
    if (idx >= 0) {
      setActiveIndex(idx);
      showToast(chapter);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title={`Reader · ${bookTitle}`}>
        <div style={{ marginBottom: '0.75rem' }}>
          <label
            htmlFor="kb-reader-book-select"
            style={{ display: 'block', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginBottom: '0.25rem' }}
          >
            Choose book to read
          </label>
          <select
            id="kb-reader-book-select"
            name="readerBook"
            value={bookId}
            onChange={(e) => void selectBook(e.target.value)}
            style={{
              width: '100%',
              minHeight: '44px',
              padding: '0.4rem 0.7rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
            }}
          >
            {!books.some((b) => b.bookId === bookId) && (
              <option value={bookId}>
                {bookTitle} ({lines.length} lines)
              </option>
            )}
            {books.map((b) => (
              <option key={b.bookId} value={b.bookId}>
                {b.title} ({b.lineCount} lines · {b.source})
              </option>
            ))}
            {!books.some((b) => b.bookId === FIXTURE_BOOK_ID) && bookId !== FIXTURE_BOOK_ID && (
              <option value={FIXTURE_BOOK_ID}>Fixture Book (40 lines)</option>
            )}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Button onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play read-along'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            disabled={activeIndex === 0}
          >
            Prev line
          </Button>
          <Button
            variant="secondary"
            onClick={() => setActiveIndex((i) => Math.min(lines.length - 1, i + 1))}
            disabled={activeIndex >= lines.length - 1}
          >
            Next line
          </Button>
          <Button
            variant={hinglishOn ? 'primary' : 'secondary'}
            onClick={() => void toggleHinglish()}
            aria-pressed={hinglishOn}
          >
            {hinglishOn ? 'Hinglish: ON' : 'Hinglish'}
          </Button>
          <select
            id="kb-reader-voice-select"
            name="readerVoice"
            aria-label="Reader voice language"
            value={lang}
            onChange={(e) => {
              const next = e.target.value as UiLang;
              setLang(next);
              const switched = switchLanguageAndVoice(next);
              showToast(`${switched.voice.bulbulVoiceId} (${switched.switchMs} ms)`);
            }}
            style={{
              minHeight: '44px',
              padding: '0.4rem 0.7rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
            }}
          >
            {SUPPORTED_UI_LANGS.map((code) => (
              <option key={code} value={code}>
                {VOICE_PROFILES[code].label}
              </option>
            ))}
          </select>
        </div>
        <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Voice: <code>{voice.bulbulVoiceId}</code> · Line {activeIndex + 1} / {lines.length}
          {audioStatus === 'live' ? ' · Live Bulbul v4 audio' : ''}
        </p>
      </Card>

      {chapters.length > 1 ? (
        <Card title="Chapters">
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {chapters.slice(0, 12).map((ch) => (
              <Button
                key={ch}
                variant={activeLine?.chapter === ch ? 'primary' : 'secondary'}
                onClick={() => jumpToChapter(ch)}
              >
                {ch}
              </Button>
            ))}
          </div>
        </Card>
      ) : null}

      {audioStatus === 'loading' && (
        <HonestState status="loading" message="Synthesizing line with Bulbul v4..." />
      )}
      {audioStatus === 'fallback' && audioNote && (
        <HonestState status="error" message={audioNote} />
      )}
      {hinglishOn && hinglishNote && (
        <HonestState status="error" message={hinglishNote} />
      )}

      <Card>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            fontFamily: 'var(--kb-font-serif)',
            lineHeight: 1.6,
          }}
        >
          {lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={line.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIndex(idx);
                  }
                }}
                aria-current={isActive ? 'location' : undefined}
                style={{
                  padding: '0.35rem 0.5rem',
                  borderRadius: 'var(--kb-radius)',
                  borderLeft: isActive ? '3px solid var(--kb-ink)' : '3px solid transparent',
                  background: isActive ? 'rgba(0,0,0,0.04)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: isActive ? 600 : 400,
                }}
              >
                {hinglishOn && hinglishCache[line.id] ? hinglishCache[line.id] : line.text}
              </div>
            );
          })}
        </div>
      </Card>

      <Toast message={toast} />
    </div>
  );
}
