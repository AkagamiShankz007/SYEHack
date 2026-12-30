import { Icon } from '../components/Icon.tsx';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { SUPPORTED_UI_LANGS, VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';
import { getActiveBook, setActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import {
  deriveStoryTitle,
  getCustomBookTitle,
  getSampleBook,
  saveCustomBookTitle,
} from '../lib/journeyProgress.ts';
import { getLocalBook, loadLocalBooks, renameLocalBook, saveLocalBook } from '../lib/localShelf.ts';

interface ShelfItem {
  bookId: string;
  title: string;
  lineCount: number;
  source: string;
}

interface BooksShelfProps {
  lang?: UiLang;
  onBookChosen: () => void;
}

export function BooksShelf({ lang = 'en', onBookChosen }: BooksShelfProps) {
  const [mode, setMode] = useState<'none' | 'paste' | 'photo' | 'link'>('none');
  const [ocrLang, setOcrLang] = useState<UiLang>(lang);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [urlText, setUrlText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [shelf, setShelf] = useState<ShelfItem[]>([]);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [, setTitleRevision] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);

  function stopCamera() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCameraOpen(false);
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  async function openCamera() {
    setMessage(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      cameraFallbackInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      // Fallback to native file input if permission denied or no camera available
      cameraFallbackInputRef.current?.click();
    }
  }

  function captureFromCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `page-${Date.now()}.jpg`, { type: 'image/jpeg' });
        void handlePhotoFile(file);
      },
      'image/jpeg',
      0.9,
    );
  }

  const sample = getSampleBook();
  const sampleDisplayTitle = getCustomBookTitle(sample.bookId) ?? sample.title;

  function resolveShelfTitle(book: ShelfItem): string {
    const custom = getCustomBookTitle(book.bookId);
    if (custom) return custom;
    const active = getActiveBook();
    if (active && active.bookId === book.bookId) {
      return deriveStoryTitle(active.title, active.lines, book.bookId);
    }
    return deriveStoryTitle(book.title, [], book.bookId);
  }

  function commitBookTitle(bookId: string) {
    const cleaned = saveCustomBookTitle(bookId, draftTitle);
    renameLocalBook(bookId, cleaned);
    const active = getActiveBook();
    if (active && active.bookId === bookId) {
      setActiveBook({ ...active, title: cleaned });
    }
    setEditingBookId(null);
    setTitleRevision((r) => r + 1);
  }

  function mergeWithLocalShelf(serverBooks: ShelfItem[]): ShelfItem[] {
    const byId = new Map<string, ShelfItem>();
    for (const lb of loadLocalBooks()) {
      byId.set(lb.bookId, {
        bookId: lb.bookId,
        title: lb.title,
        lineCount: lb.lines.length,
        source: lb.source,
      });
    }
    for (const sb of serverBooks) {
      byId.set(sb.bookId, sb);
    }
    return [...byId.values()];
  }

  async function loadShelf() {
    // Show locally persisted books immediately even before the server responds.
    setShelf(mergeWithLocalShelf([]));
    try {
      const res = await fetch(`${API_BASE}/api/intake/books`);
      if (res.ok) {
        const data = (await res.json()) as { books?: ShelfItem[] };
        if (data.books) setShelf(mergeWithLocalShelf(data.books));
      }
    } catch {
      // Offline — locally saved books and sample story remain available.
    }
  }

  useEffect(() => {
    void loadShelf();
  }, []);

  async function sendIntake(payload: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/api/intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        bookId?: string;
        title?: string;
        lines?: BookLine[];
        error?: string;
      };
      if (!res.ok || !data.bookId || !data.lines) {
        setMessage(data.error ?? 'Could not add that right now.');
        return;
      }
      const smartTitle = deriveStoryTitle(data.title ?? String(payload.title ?? ''), data.lines, data.bookId);
      saveCustomBookTitle(data.bookId, smartTitle);
      saveLocalBook({ bookId: data.bookId, title: smartTitle, lines: data.lines, source: String(payload.mode ?? 'intake') });
      setActiveBook({ bookId: data.bookId, title: smartTitle, lines: data.lines });
      await loadShelf();
      onBookChosen();
    } catch {
      setMessage('No connection to the server right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const isBinary = /\.(pdf|epub|docx|doc|azw3|azw|mobi)$/i.test(file.name);
    if (isBinary) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      await sendIntake({ mode: 'file', filename: file.name, title: file.name, contentBase64: btoa(bin) });
    } else {
      await sendIntake({ mode: 'file', filename: file.name, title: file.name, text: await file.text() });
    }
  }

  async function handlePhotoFile(file: File) {
    setBusy(true);
    setMessage('Reading photo…');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      const res = await fetch(`${API_BASE}/api/capture/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: btoa(bin),
          filename: file.name,
          mimeType: file.type || 'image/jpeg',
          title: file.name,
          lang: ocrLang === 'hinglish' ? 'hi' : ocrLang,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        bookId?: string;
        title?: string;
        lines?: BookLine[];
        error?: string;
      };
      if (!res.ok || !data.bookId || !data.lines) {
        setMessage(data.error ?? 'Could not read that photo.');
        return;
      }
      const smartTitle = deriveStoryTitle(data.title ?? file.name, data.lines, data.bookId);
      saveCustomBookTitle(data.bookId, smartTitle);
      saveLocalBook({ bookId: data.bookId, title: smartTitle, lines: data.lines, source: 'camera' });
      setActiveBook({ bookId: data.bookId, title: smartTitle, lines: data.lines });
      await loadShelf();
      onBookChosen();
    } catch {
      setMessage('Could not reach the photo reader.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await handlePhotoFile(file);
  }

  async function openServerBook(bookId: string) {
    try {
      const res = await fetch(`${API_BASE}/api/intake/books/${encodeURIComponent(bookId)}`);
      if (res.ok) {
        const data = (await res.json()) as { bookId: string; title: string; lines: BookLine[] };
        const syncedTitle = deriveStoryTitle(data.title, data.lines, data.bookId);
        saveLocalBook({ bookId: data.bookId, title: syncedTitle, lines: data.lines, source: 'server' });
        setActiveBook({ bookId: data.bookId, title: syncedTitle, lines: data.lines });
        onBookChosen();
        return;
      }
    } catch {
      // Fall back to locally saved copy below.
    }
    const local = getLocalBook(bookId);
    if (local) {
      const syncedTitle = deriveStoryTitle(local.title, local.lines, local.bookId);
      setActiveBook({ bookId: local.bookId, title: syncedTitle, lines: local.lines });
      onBookChosen();
      return;
    }
    setMessage('Could not open book right now.');
  }

  function openSample() {
    setActiveBook({ bookId: sample.bookId, title: sampleDisplayTitle, lines: sample.lines });
    onBookChosen();
  }

  function renderEditableRow(bookId: string, displayTitle: string, meta: string, onOpen: () => void, emoji: ReactNode) {
    if (editingBookId === bookId) {
      return (
        <div key={bookId} className="kbj-card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <input
            type="text"
            className="kbj-input"
            aria-label="Edit book title"
            value={draftTitle}
            autoFocus
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBookTitle(bookId);
              if (e.key === 'Escape') setEditingBookId(null);
            }}
            style={{ minHeight: '44px', padding: '8px 12px', fontSize: '15px' }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <button
              type="button"
              className="kbj-btn kbj-btn--secondary"
              style={{ minHeight: '42px', fontSize: '14px' }}
              onClick={() => setEditingBookId(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="kbj-btn"
              style={{ minHeight: '42px', fontSize: '14px' }}
              onClick={() => commitBookTitle(bookId)}
            >
              Save
            </button>
          </div>
        </div>
      );
    }

    return (
      <div key={bookId} className="kbj-shelf-row">
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ flex: 1, minWidth: 0, justifyContent: 'space-between' }}
          onClick={onOpen}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {emoji} {displayTitle}
          </span>
          <span style={{ opacity: 0.7, fontSize: '13px', flexShrink: 0 }}>{meta}</span>
        </button>
        <button
          type="button"
          className="kbj-shelf-edit-btn"
          aria-label={`Edit title for ${displayTitle}`}
          onClick={() => {
            setDraftTitle(displayTitle);
            setEditingBookId(bookId);
          }}
        >
          Edit
        </button>
      </div>
    );
  }

  return (
    <div className="kbj-screen">
      <div>
        <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 800 }}>Add a book</h1>
        <p style={{ margin: '4px 0 0', fontSize: '15px', color: 'var(--kb-text-secondary)' }}>
          Pick anything to read, and we’ll make quizzes from what you finish.
        </p>
      </div>

      <div className="kbj-tile-grid">
        <button
          type="button"
          className={`kbj-tile ${mode === 'paste' ? 'kbj-tile--active' : ''}`}
          onClick={() => setMode(mode === 'paste' ? 'none' : 'paste')}
        >
          <Icon name="file-text" size={30} />
          <span>Paste text</span>
        </button>

        <label className="kbj-tile" style={{ cursor: 'pointer' }}>
          <Icon name="upload" size={30} />
          <span>Pick a file</span>
          <input
            type="file"
            accept=".pdf,.txt,.md,.epub,.docx,.rtf"
            onChange={(e) => void handleFile(e)}
            style={{ display: 'none' }}
          />
        </label>

        <button
          type="button"
          className={`kbj-tile ${mode === 'photo' ? 'kbj-tile--active' : ''}`}
          onClick={() => setMode(mode === 'photo' ? 'none' : 'photo')}
        >
          <Icon name="camera" size={30} />
          <span>Take photo</span>
        </button>

        <button
          type="button"
          className={`kbj-tile ${mode === 'link' ? 'kbj-tile--active' : ''}`}
          onClick={() => setMode(mode === 'link' ? 'none' : 'link')}
        >
          <Icon name="link-2" size={30} />
          <span>Web link</span>
        </button>
      </div>

      {mode === 'paste' ? (
        <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="text"
            className="kbj-input"
            placeholder="Title (optional, since we auto-name it if blank)"
            value={pasteTitle}
            onChange={(e) => setPasteTitle(e.target.value)}
            style={{ minHeight: '46px', padding: '10px 14px', fontSize: '15px' }}
          />
          <textarea
            rows={4}
            className="kbj-input"
            placeholder="Paste a short story or study notes…"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <button
            type="button"
            className="kbj-btn"
            disabled={!pasteText.trim() || busy}
            onClick={() => {
              const inferredTitle = deriveStoryTitle(
                pasteTitle,
                pasteText.split('\n').filter(Boolean).map((text) => ({ text })),
              );
              void sendIntake({ mode: 'paste', title: inferredTitle, text: pasteText });
            }}
          >
            {busy ? 'Adding…' : 'Start reading this →'}
          </button>
        </div>
      ) : null}

      {mode === 'photo' ? (
        <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--kb-text-secondary)' }}>
              Page language (OCR)
            </span>
            <select
              className="kbj-input"
              style={{ minHeight: '44px', padding: '8px 12px', fontSize: '15px' }}
              value={ocrLang}
              onChange={(e) => setOcrLang(e.target.value as UiLang)}
            >
              {SUPPORTED_UI_LANGS.filter((l) => l !== 'hinglish').map((id) => (
                <option key={id} value={id}>
                  {VOICE_PROFILES[id].label}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <button
              type="button"
              className="kbj-btn"
              style={{ minHeight: '48px', fontSize: '14px' }}
              disabled={busy}
              onClick={() => void openCamera()}
            >
              <Icon name="camera" size={18} /> Camera
            </button>
            <input
              ref={cameraFallbackInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhoto(e)}
              style={{ display: 'none' }}
            />
            <label className="kbj-btn kbj-btn--secondary" style={{ cursor: 'pointer', minHeight: '48px', fontSize: '14px' }}>
              <Icon name="upload" size={18} /> Gallery
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhoto(e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>
          {cameraOpen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
              <video
                ref={videoRef}
                playsInline
                muted
                style={{
                  width: '100%',
                  borderRadius: '12px',
                  background: '#000',
                  maxHeight: '320px',
                  objectFit: 'cover',
                }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  className="kbj-btn kbj-btn--secondary"
                  style={{ minHeight: '44px', fontSize: '14px' }}
                  onClick={stopCamera}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="kbj-btn"
                  style={{ minHeight: '44px', fontSize: '14px' }}
                  onClick={captureFromCamera}
                >
                  <Icon name="camera" size={16} /> Snap photo
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {mode === 'link' ? (
        <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="url"
            className="kbj-input"
            placeholder="https://arxiv.org/pdf/1706.03762"
            value={urlText}
            onChange={(e) => setUrlText(e.target.value)}
          />
          <button
            type="button"
            className="kbj-btn"
            disabled={!urlText.trim() || busy}
            onClick={() => void sendIntake({ mode: 'url', url: urlText })}
          >
            {busy ? 'Opening…' : 'Open link →'}
          </button>
        </div>
      ) : null}

      {message ? (
        <div className="kbj-card" style={{ fontSize: '15px', borderColor: 'var(--kb-recall-amber)' }}>
          {message}
        </div>
      ) : null}

      <div>
        <h2 style={{ margin: '8px 0 10px', fontSize: '18px', fontWeight: 800 }}>Your Shelf</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {renderEditableRow(sample.bookId, sampleDisplayTitle, 'Story', openSample, <Icon name="book-marked" size={24} />)}
          {shelf.map((book) =>
            renderEditableRow(
              book.bookId,
              resolveShelfTitle(book),
              `${book.lineCount} lines`,
              () => void openServerBook(book.bookId),
              <Icon name="book-open" size={24} />,
            ),
          )}
        </div>
      </div>
    </div>
  );
}
