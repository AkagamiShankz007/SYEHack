import { createHash } from 'node:crypto';
import type { BookLine } from '../../../packages/contracts/index.ts';

export type BookLang = BookLine['lang'];

export interface StoredBook {
  bookId: string;
  title: string;
  author?: string;
  source: 'paste' | 'file' | 'url' | 'kindle' | 'curated' | 'camera' | 'live';
  format: string;
  lang: BookLang;
  contentHash: string;
  rawText: string;
  lines: BookLine[];
  createdAt: string;
  byteLength: number;
}

/** Stable line ID matching frozen contract: sha256(bookId + ordinal + text). */
export function computeLineId(bookId: string, ordinal: number, text: string): string {
  return createHash('sha256').update(`${bookId}${ordinal}${text}`).digest('hex');
}

/** Content hash for idempotent re-ingest. */
export function computeContentHash(rawText: string): string {
  return createHash('sha256').update(rawText, 'utf8').digest('hex');
}

/** Derive a stable bookId from its content hash. */
export function computeBookId(contentHash: string, explicitId?: string): string {
  if (explicitId && explicitId.trim().length > 0) {
    return explicitId.trim();
  }
  return `book-${contentHash.slice(0, 12)}`;
}

/** Split raw text into lossless lines while preserving exact text content. */
export function splitIntoLines(
  rawText: string,
  bookId: string,
  lang: BookLang = 'en',
  defaultChapter = 'Chapter 1',
): BookLine[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  let chapter = defaultChapter;
  const lines: BookLine[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const text = rawLines[i];
    const headingMatch = text.match(/^(?:#{1,3}\s+|chapter\s+\d+[:.\s-]*)(\S.*)$/i);
    if (headingMatch && text.trim().length <= 120) {
      chapter = text.replace(/^#{1,3}\s+/, '').trim() || chapter;
    }
    const ordinal = i;
    lines.push({
      id: computeLineId(bookId, ordinal, text),
      ordinal,
      chapter,
      text,
      lang,
    });
  }

  return lines;
}

/** Reconstruct raw text byte-identically from stored BookLine[]. */
export function reconstructText(lines: BookLine[]): string {
  return [...lines]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((line) => line.text)
    .join('\n');
}

class LineStore {
  private readonly books = new Map<string, StoredBook>();
  private readonly hashToBookId = new Map<string, string>();

  /**
   * Idempotent upsert: if the exact content hash is already stored, returns the
   * existing StoredBook without duplicating lines or changing line IDs.
   */
  put(input: {
    rawText: string;
    title: string;
    author?: string;
    source: StoredBook['source'];
    format: string;
    lang?: BookLang;
    explicitId?: string;
  }): { book: StoredBook; deduplicated: boolean } {
    const normalized = input.rawText.replace(/\r\n/g, '\n');
    const contentHash = computeContentHash(normalized);
    const existingId = this.hashToBookId.get(contentHash);
    if (existingId) {
      const existing = this.books.get(existingId);
      if (existing) {
        return { book: existing, deduplicated: true };
      }
    }

    const bookId = computeBookId(contentHash, input.explicitId);
    const lang = input.lang ?? 'en';
    const lines = splitIntoLines(normalized, bookId, lang);
    const stored: StoredBook = {
      bookId,
      title: input.title.trim() || 'Untitled',
      author: input.author?.trim() || undefined,
      source: input.source,
      format: input.format,
      lang,
      contentHash,
      rawText: normalized,
      lines,
      createdAt: new Date().toISOString(),
      byteLength: Buffer.byteLength(normalized, 'utf8'),
    };

    this.books.set(bookId, stored);
    this.hashToBookId.set(contentHash, bookId);
    return { book: stored, deduplicated: false };
  }

  get(bookId: string): StoredBook | undefined {
    return this.books.get(bookId);
  }

  getLines(bookId: string): BookLine[] {
    return this.books.get(bookId)?.lines ?? [];
  }

  list(): StoredBook[] {
    return [...this.books.values()];
  }

  clear(): void {
    this.books.clear();
    this.hashToBookId.clear();
  }
}

export const lineStore = new LineStore();
