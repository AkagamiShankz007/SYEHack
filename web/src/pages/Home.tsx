import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import type { HabitState } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState, StreakFlame, Toast } from '../components/kit/index.tsx';
import { CameraViewfinder } from '../components/CameraViewfinder.tsx';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';
import { setActiveBook } from '../lib/activeBook.ts';
import type { BookLine } from '../../../packages/contracts/index.ts';
import {
  SUPPORTED_UI_LANGS,
  VOICE_PROFILES,
  switchLanguageAndVoice,
  type UiLang,
} from '../i18n/catalogue.ts';

interface IngestSummary {
  id: string;
  bookId: string;
  title: string;
  lineCount: number;
  byteLength: number;
  deduplicated: boolean;
  contentHash: string;
}

interface ShelfBook {
  bookId: string;
  title: string;
  author?: string;
  lineCount: number;
  source: string;
}

export function Home() {
  const [lang, setLang] = useState<UiLang>('en');
  const [pasteText, setPasteText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [kindleText, setKindleText] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'offline'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastIngest, setLastIngest] = useState<IngestSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [habit, setHabit] = useState<HabitState | null>(null);
  const [shelfBooks, setShelfBooks] = useState<ShelfBook[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);

  const switched = switchLanguageAndVoice(lang);
  const t = switched.strings;

  async function refreshShelf() {
    try {
      const res = await fetch(`${API_BASE}/api/intake/books`);
      if (res.ok) {
        const data = (await res.json()) as { books?: ShelfBook[] };
        if (data.books) setShelfBooks(data.books);
      }
    } catch {
      // Keep existing shelf list when offline.
    }
  }

  useEffect(() => {
    let active = true;
    const deviceId = getDeviceId();
    fetch(`${API_BASE}/api/habit?deviceId=${encodeURIComponent(deviceId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<HabitState> | null) => {
        if (active && data && typeof data.streakDays === 'number' && typeof data.xp === 'number') {
          setHabit(data as HabitState);
        }
      })
      .catch(() => {
        if (active) setHabit(null);
      });
    fetch(`${API_BASE}/api/intake/books`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { books?: ShelfBook[] } | null) => {
        if (active && data?.books) setShelfBooks(data.books);
      })
      .catch(() => {
        if (active) setShelfBooks([]);
      });
    return () => {
      active = false;
    };
  }, []);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2600);
  }

  async function submitIntake(payload: Record<string, unknown>) {
    setStatus('loading');
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, lang: lang === 'hinglish' ? 'en' : lang }),
      });
      const data = (await res.json()) as Partial<IngestSummary> & {
        error?: string;
        lines?: BookLine[];
      };
      if (!res.ok) {
        setStatus('error');
        setErrorMsg(data.error ?? t.statusError);
        return;
      }
      setLastIngest(data as IngestSummary);
      if (data.bookId && data.title && Array.isArray(data.lines) && data.lines.length > 0) {
        setActiveBook({
          bookId: data.bookId,
          title: data.title,
          lines: data.lines,
          contentHash: data.contentHash,
        });
      }
      setStatus('ready');
      void refreshShelf();
      showToast(`${t.statusReady}: ${data.lineCount ?? 0} ${t.linesLabel}`);
    } catch {
      setStatus('offline');
      setErrorMsg(t.statusOffline);
    }
  }

  async function handleFile(file: File) {
    const isBinary = /\.(epub|docx|doc|pdf|azw3|azw|mobi)$/i.test(file.name);
    if (isBinary) {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      await submitIntake({
        mode: 'file',
        filename: file.name,
        title: file.name,
        contentBase64: btoa(binary),
      });
      return;
    }
    const text = await file.text();
    await submitIntake({
      mode: 'file',
      filename: file.name,
      title: file.name,
      text,
    });
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void handleFile(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-2xl)' }}>
              {t.appName}
            </h1>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--kb-ink-muted)' }}>{t.tagline}</p>
          </div>
          {habit ? (
            <StreakFlame days={habit.streakDays} />
          ) : (
            <span style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
              {t.streakUnavailable}
            </span>
          )}
        </div>

        <div style={{ marginTop: 'var(--kb-space-3)' }}>
          <label
            htmlFor="kb-lang-select"
            style={{ display: 'block', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginBottom: '0.25rem' }}
          >
            {t.langLabel} · {t.voiceReady}: {VOICE_PROFILES[lang].bulbulVoiceId}
          </label>
          <select
            id="kb-lang-select"
            aria-label={t.langLabel}
            value={lang}
            onChange={(e) => {
              const next = e.target.value as UiLang;
              setLang(next);
              const res = switchLanguageAndVoice(next);
              showToast(`${res.voice.label} · ${res.switchMs} ms`);
            }}
            style={{
              minHeight: '44px',
              padding: '0.5rem 0.75rem',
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
      </Card>

      {status === 'loading' && <HonestState status="loading" message={t.statusLoading} />}
      {status === 'error' && errorMsg && <HonestState status="error" message={errorMsg} />}
      {status === 'offline' && errorMsg && <HonestState status="offline" message={errorMsg} />}
      {status === 'idle' && !lastIngest && <HonestState status="empty" message={t.statusEmpty} />}
      {status === 'ready' && lastIngest && (
        <Card title={t.statusReady}>
          <p style={{ margin: 0, fontSize: 'var(--kb-text-sm)' }}>
            <strong>{lastIngest.title}</strong> · {lastIngest.lineCount} {t.linesLabel} ·{' '}
            <code>{lastIngest.contentHash.slice(0, 10)}</code>
          </p>
          {lastIngest.deduplicated ? (
            <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
              {t.deduplicatedNote}
            </p>
          ) : null}
        </Card>
      )}

      <Card title={t.intakeFileTitle}>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          style={{
            border: '1px dashed var(--kb-border)',
            borderRadius: 'var(--kb-radius)',
            padding: 'var(--kb-space-4)',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: '0 0 0.5rem', fontSize: 'var(--kb-text-sm)' }}>{t.intakeFileDrop}</p>
          <p style={{ margin: '0 0 0.75rem', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
            {t.intakeFileHint}
          </p>
          <input
            id="kb-file-input"
            name="bookFile"
            type="file"
            aria-label={t.intakeFileTitle}
            accept=".epub,.pdf,.txt,.docx,.doc,.md,.rtf,.azw3,.azw,.mobi,.html"
            onChange={onFileChange}
          />
        </div>
      </Card>

      <Card title={t.intakePasteTitle}>
        <textarea
          id="kb-paste-text"
          name="pasteText"
          aria-label={t.intakePasteTitle}
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder={t.intakePastePlaceholder}
          rows={4}
          style={{
            width: '100%',
            padding: '0.75rem',
            borderRadius: 'var(--kb-radius)',
            border: '1px solid var(--kb-border)',
            background: 'var(--kb-paper)',
            color: 'var(--kb-ink)',
            fontFamily: 'var(--kb-font-serif)',
            boxSizing: 'border-box',
          }}
        />
        <div style={{ marginTop: 'var(--kb-space-2)' }}>
          <Button
            onClick={() => void submitIntake({ mode: 'paste', title: t.intakePasteTitle, text: pasteText })}
            disabled={pasteText.trim().length === 0}
          >
            {t.intakePasteAction}
          </Button>
        </div>
      </Card>

      <Card title={t.intakeUrlTitle}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            id="kb-url-input"
            name="intakeUrl"
            type="url"
            aria-label={t.intakeUrlTitle}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t.intakeUrlPlaceholder}
            style={{
              flex: 1,
              minWidth: '180px',
              minHeight: '44px',
              padding: '0.5rem 0.75rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
            }}
          />
          <Button
            onClick={() => void submitIntake({ mode: 'url', url: urlInput })}
            disabled={urlInput.trim().length === 0}
          >
            {t.intakeUrlAction}
          </Button>
        </div>
      </Card>

      <Card title="Photo OCR & Live Scan">
        <p style={{ margin: '0 0 10px', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-muted)' }}>
          Scan physical book pages with Sarvam Document AI (Vision).
        </p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Button onClick={() => setCameraOpen(true)}>Photo OCR</Button>
          <Button variant="secondary" onClick={() => setCameraOpen(true)}>Live scan</Button>
        </div>
      </Card>

      <CameraViewfinder
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={() => void refreshShelf()}
      />

      <Card title={t.intakeKindleTitle}>
        <p style={{ margin: '0 0 0.5rem', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          {t.intakeKindleHint}
        </p>
        <textarea
          id="kb-kindle-text"
          name="kindleText"
          aria-label={t.intakeKindleTitle}
          value={kindleText}
          onChange={(e) => setKindleText(e.target.value)}
          placeholder="My Clippings.txt"
          rows={3}
          style={{
            width: '100%',
            padding: '0.75rem',
            borderRadius: 'var(--kb-radius)',
            border: '1px solid var(--kb-border)',
            background: 'var(--kb-paper)',
            color: 'var(--kb-ink)',
            boxSizing: 'border-box',
          }}
        />
        <div style={{ marginTop: 'var(--kb-space-2)' }}>
          <Button
            variant="secondary"
            onClick={() => void submitIntake({ mode: 'kindle', text: kindleText })}
            disabled={kindleText.trim().length === 0}
          >
            {t.intakeKindleAction}
          </Button>
        </div>
      </Card>

      <Card title={t.intakeAudioTitle}>
        <p style={{ margin: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          {t.intakeAudioFlagged}
        </p>
      </Card>

      <Card title="Public-Domain & Ingested Shelf">
        <p className="kb-mono" style={{ margin: '-6px 0 10px', fontSize: '10px', color: 'var(--kb-text-muted)' }}>
          Auto-refreshed after ingest &amp; capture
        </p>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '8px',
          }}
        >
          {shelfBooks.length === 0 ? (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 0',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 'var(--kb-text-sm)' }}>
                  Fixture Book ({FIXTURE_LINES.length} {t.linesLabel})
                </div>
                <div style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
                  {FIXTURE_BOOK_ID}
                </div>
              </div>
              <Button
                variant="secondary"
                onClick={() =>
                  void submitIntake({
                    mode: 'curated',
                    explicitId: FIXTURE_BOOK_ID,
                    title: `Fixture Book (${FIXTURE_LINES.length} lines)`,
                    text: FIXTURE_LINES.map((l) => l.text).join('\n'),
                  })
                }
              >
                {t.shelfOpen}
              </Button>
            </div>
          ) : (
            shelfBooks.map((book) => (
              <div
                key={book.bookId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0',
                  borderBottom: '1px solid var(--kb-border)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 'var(--kb-text-sm)' }}>{book.title}</div>
                  <div style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
                    {book.author ? `${book.author} · ` : ''}
                    {book.lineCount} {t.linesLabel} · {book.source}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const res = await fetch(`${API_BASE}/api/intake/books/${encodeURIComponent(book.bookId)}`);
                    if (!res.ok) {
                      setStatus('error');
                      setErrorMsg(t.statusError);
                      return;
                    }
                    const data = (await res.json()) as {
                      bookId: string;
                      title: string;
                      contentHash?: string;
                      lineCount: number;
                      lines: BookLine[];
                    };
                    setActiveBook({
                      bookId: data.bookId,
                      title: data.title,
                      lines: data.lines,
                      contentHash: data.contentHash,
                    });
                    setLastIngest({
                      id: data.bookId,
                      bookId: data.bookId,
                      title: data.title,
                      lineCount: data.lineCount,
                      byteLength: 0,
                      deduplicated: true,
                      contentHash: data.contentHash ?? '',
                    });
                    setStatus('ready');
                    showToast(`${t.statusReady}: ${data.lineCount} ${t.linesLabel}`);
                  }}
                >
                  {t.shelfOpen}
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Toast message={toast} />
    </div>
  );
}
