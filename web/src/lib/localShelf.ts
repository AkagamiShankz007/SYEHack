import type { BookLine } from '../../../packages/contracts/index.ts';

export interface SavedLocalBook {
  bookId: string;
  title: string;
  lines: BookLine[];
  source: string;
  savedAt: string;
}

const STORAGE_KEY = 'kb_saved_books_v1';
const MAX_SAVED_BOOKS = 15;

export function loadLocalBooks(): SavedLocalBook[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is SavedLocalBook =>
        Boolean(b) &&
        typeof (b as SavedLocalBook).bookId === 'string' &&
        Array.isArray((b as SavedLocalBook).lines) &&
        (b as SavedLocalBook).lines.length > 0,
    );
  } catch {
    return [];
  }
}

export function saveLocalBook(book: {
  bookId: string;
  title: string;
  lines: BookLine[];
  source?: string;
}): void {
  if (!book.bookId || book.lines.length === 0) return;
  try {
    const existing = loadLocalBooks().filter((b) => b.bookId !== book.bookId);
    const next: SavedLocalBook[] = [
      {
        bookId: book.bookId,
        title: book.title,
        lines: book.lines,
        source: book.source ?? 'saved',
        savedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, MAX_SAVED_BOOKS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota full for a huge PDF — keep existing shelf intact without crashing.
  }
}

export function getLocalBook(bookId: string): SavedLocalBook | null {
  return loadLocalBooks().find((b) => b.bookId === bookId) ?? null;
}

export function renameLocalBook(bookId: string, nextTitle: string): void {
  try {
    const list = loadLocalBooks();
    const idx = list.findIndex((b) => b.bookId === bookId);
    if (idx === -1) return;
    list[idx] = { ...list[idx], title: nextTitle };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}
