import type { BookLine } from '../../../packages/contracts/index.ts';

export interface ActiveBook {
  bookId: string;
  title: string;
  lines: BookLine[];
  contentHash?: string;
}

const STORAGE_KEY = 'kb_active_book_v1';
let memoryBook: ActiveBook | null = null;

export function setActiveBook(book: ActiveBook): void {
  memoryBook = book;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(book));
  } catch {
    // Ignore storage quota errors for very large PDFs; memoryBook still holds it for this tab.
  }
}

export function getActiveBook(): ActiveBook | null {
  if (memoryBook) return memoryBook;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveBook;
    if (parsed && Array.isArray(parsed.lines) && parsed.lines.length > 0) {
      memoryBook = parsed;
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}
