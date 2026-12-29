import { useEffect, useState, type ChangeEvent } from 'react';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { getActiveBook, setActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import {
  deriveStoryTitle,
  getCustomBookTitle,
  getSampleBook,
  saveCustomBookTitle,
} from '../lib/journeyProgress.ts';
import { IconBookOpen, IconBookmark, IconCamera, IconFileText, IconLink, IconUpload } from '../components/Icons.tsx';

interface ShelfItem {
  bookId: string;
  title: string;
  lineCount: number;
  source: string;
}

interface BooksShelfProps {
  onBookChosen: () => void;
}

export function BooksShelf({ onBookChosen }: BooksShelfProps) {
  const [mode, setMode] = useState<'none' | 'paste' | 'link'>('none');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [urlText, setUrlText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [shelf, setShelf] = useState<ShelfItem[]>([]);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [, setTitleRevision] = useState(0);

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
    const active = getActiveBook();
    if (active && active.bookId === bookId) {
      setActiveBook({ ...active, title: cleaned });
    }
    setEditingBookId(null);
    setTitleRevision((r) => r + 1);
  }

  async function loadShelf() {
    try {
      const res = await fetch(`${API_BASE}/api/intake/books`);
      if (res.ok) {
        const data = (await res.json()) as { books?: ShelfItem[] };
        if (data.books) setShelf(data.books);
      }
    } catch {
      // Offline — sample story still works.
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

  async function handlePhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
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
      setActiveBook({ bookId: data.bookId, title: smartTitle, lines: data.lines });
      await loadShelf();
      onBookChosen();
    } catch {
      setMessage('Could not reach the photo reader.');
    } finally {
      setBusy(false);
    }
  }

  async function openServerBook(bookId: string) {
    try {
      const res = await fetch(`${API_BASE}/api/intake/books/${encodeURIComponent(bookId)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { bookId: string; title: string; lines: BookLine[] };
      const syncedTitle = deriveStoryTitle(data.title, data.lines, data.bookId);
      setActiveBook({ bookId: data.bookId, title: syncedTitle, lines: data.lines });
      onBookChosen();
    } catch {
      setMessage('Could not open book right now.');
    }
  }

  function openSample() {
    setActiveBook({ bookId: sample.bookId, title: sampleDisplayTitle, lines: sample.lines });
    onBookChosen();
  }

  function renderEditableRow(bookId: string, displayTitle: string, meta: string, onOpen: () => void, icon: React.ReactNode) {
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
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            {icon} {displayTitle}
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
          Pick anything to read — we’ll make quizzes from what you finish.
        </p>
      </div>

      <div className="kbj-tile-grid">
        <button
          type="button"
          className={`kbj-tile ${mode === 'paste' ? 'kbj-tile--active' : ''}`}
          onClick={() => setMode(mode === 'paste' ? 'none' : 'paste')}
        >
          <span style={{ display: 'inline-flex' }}><IconFileText size={26} /></span>
          <span>Paste text</span>
        </button>

        <label className="kbj-tile" style={{ cursor: 'pointer' }}>
          <span style={{ display: 'inline-flex' }}><IconUpload size={26} /></span>
          <span>Pick a file</span>
          <input
            type="file"
            accept=".pdf,.txt,.md,.epub,.docx,.rtf"
            onChange={(e) => void handleFile(e)}
            style={{ display: 'none' }}
          />
        </label>

        <label className="kbj-tile" style={{ cursor: 'pointer' }}>
          <span style={{ display: 'inline-flex' }}><IconCamera size={26} /></span>
          <span>Take photo</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handlePhoto(e)}
            style={{ display: 'none' }}
          />
        </label>

        <button
          type="button"
          className={`kbj-tile ${mode === 'link' ? 'kbj-tile--active' : ''}`}
          onClick={() => setMode(mode === 'link' ? 'none' : 'link')}
        >
          <span style={{ display: 'inline-flex' }}><IconLink size={26} /></span>
          <span>Web link</span>
        </button>
      </div>

      {mode === 'paste' ? (
        <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            type="text"
            className="kbj-input"
            placeholder="Title (optional — we auto-name it if blank)"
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
          {renderEditableRow(sample.bookId, sampleDisplayTitle, 'Story', openSample, <IconBookmark size={18} />)}
          {shelf.map((book) =>
            renderEditableRow(
              book.bookId,
              resolveShelfTitle(book),
              `${book.lineCount} lines`,
              () => void openServerBook(book.bookId),
              <IconBookOpen size={18} />,
            ),
          )}
        </div>
      </div>
    </div>
  );
}
