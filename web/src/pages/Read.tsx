import { useEffect, useMemo, useState } from 'react';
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

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

interface BookMeta {
  bookId: string;
  title: string;
  lineCount: number;
  source: string;
}

/**
 * F9 Reader View — reads the active ingested/captured book (or any book from
 * /api/intake/books), falling back cleanly to FIXTURE_LINES if none loaded.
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
  const [toast, setToast] = useState<string | null>(null);

  const chapters = useMemo(() => [...new Set(lines.map((l) => l.chapter))], [lines]);
  const activeLine = lines[activeIndex];
  const voice = VOICE_PROFILES[lang];

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  }

  // Fetch all ingested books from the server so the user can pick any uploaded PDF/photo/paste.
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
    if (nextBookId === FIXTURE_BOOK_ID && !books.some((b) => b.bookId === FIXTURE_BOOK_ID)) {
      setBookId(FIXTURE_BOOK_ID);
      setBookTitle('Fixture Book');
      setLines(FIXTURE_LINES);
      setActiveIndex(0);
      setPlaying(false);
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
        setPlaying(false);
        showToast(`Loaded: ${data.title} (${data.lines.length} lines)`);
      }
    } catch {
      showToast('Server unreachable');
    }
  }

  useEffect(() => {
    if (!playing) return;
    const words = activeLine?.text.split(/\s+/).filter(Boolean).length ?? 6;
    const durationMs = Math.max(1200, words * 320);
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => {
        if (prev >= lines.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [playing, activeIndex, activeLine, lines.length]);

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

      <HonestState
        status="empty"
        message="Local word-timing highlight mode active. Configure SARVAM_API_KEY on the server for live Bulbul v4 audio."
      />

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
                {line.text}
              </div>
            );
          })}
        </div>
      </Card>

      <Toast message={toast} />
    </div>
  );
}
