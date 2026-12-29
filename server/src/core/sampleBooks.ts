import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { computeContentHash, lineStore, type BookLang } from './lineStore.ts';

export interface SampleBookJson {
  bookId: string;
  title: string;
  author?: string;
  lang: BookLang;
  source: string;
  checkedBy?: string;
  sections: Array<{
    chapter: string;
    text: string;
  }>;
}

export interface BookSectionView {
  id: string;
  title: string;
  lines: Array<{ id: string; ordinal: number; text: string }>;
}

export interface RegisteredSampleMeta {
  bookId: string;
  title: string;
  author?: string;
  lang: BookLang;
  source: string;
  checkedBy?: string;
  sectionCount: number;
  lineCount: number;
  sections: BookSectionView[];
}

const CONTENT_BOOKS_DIR = path.resolve(import.meta.dirname, '../../../content/books');
const sampleMetaMap = new Map<string, RegisteredSampleMeta>();

function buildRawTextFromSections(sections: SampleBookJson['sections']): string {
  return sections
    .map((sec) => `## ${sec.chapter.trim()}\n${sec.text.trim()}`)
    .join('\n');
}

function groupLinesIntoSections(
  bookId: string,
  lines: BookLine[],
  declaredSections: SampleBookJson['sections'],
): BookSectionView[] {
  const byChapter = new Map<string, Array<{ id: string; ordinal: number; text: string }>>();
  for (const line of lines) {
    const trimmed = line.text.trim();
    if (!trimmed || trimmed.startsWith('## ')) continue;
    const list = byChapter.get(line.chapter) ?? [];
    list.push({ id: line.id, ordinal: line.ordinal, text: line.text });
    byChapter.set(line.chapter, list);
  }

  return declaredSections.map((sec, idx) => {
    const title = sec.chapter.trim();
    return {
      id: `${bookId}#${idx + 1}`,
      title,
      lines: byChapter.get(title) ?? [],
    };
  });
}

export function registerSampleBooks(dir: string = CONTENT_BOOKS_DIR): RegisteredSampleMeta[] {
  sampleMetaMap.clear();
  let files: string[];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort();
  } catch {
    return [];
  }

  for (const file of files) {
    const fullPath = path.join(dir, file);
    try {
      const parsed = JSON.parse(readFileSync(fullPath, 'utf8')) as SampleBookJson;
      if (!parsed?.bookId || !parsed?.title || !Array.isArray(parsed.sections)) continue;

      const rawText = buildRawTextFromSections(parsed.sections);
      const { book } = lineStore.put({
        rawText,
        title: parsed.title,
        author: parsed.author,
        source: 'curated',
        format: 'json',
        lang: parsed.lang ?? 'en',
        explicitId: parsed.bookId,
      });

      const sections = groupLinesIntoSections(book.bookId, book.lines, parsed.sections);
      const lineCount = sections.reduce((sum, s) => sum + s.lines.length, 0);

      sampleMetaMap.set(book.bookId, {
        bookId: book.bookId,
        title: book.title,
        author: book.author,
        lang: book.lang,
        source: parsed.source || 'public-domain',
        checkedBy: parsed.checkedBy,
        sectionCount: sections.length,
        lineCount,
        sections,
      });
    } catch {
      // Skip malformed sample JSON rather than crashing server boot
    }
  }

  return [...sampleMetaMap.values()];
}

export function listRegisteredBooks(): Array<Omit<RegisteredSampleMeta, 'sections'>> {
  const result: Array<Omit<RegisteredSampleMeta, 'sections'>> = [];
  const seen = new Set<string>();

  for (const meta of sampleMetaMap.values()) {
    seen.add(meta.bookId);
    const { sections: _ignored, ...summary } = meta;
    result.push(summary);
  }

  for (const stored of lineStore.list()) {
    if (seen.has(stored.bookId)) continue;
    const contentLines = stored.lines.filter((l) => l.text.trim() && !l.text.trim().startsWith('## '));
    const chapters = new Set(contentLines.map((l) => l.chapter));
    result.push({
      bookId: stored.bookId,
      title: stored.title,
      author: stored.author,
      lang: stored.lang,
      source: stored.source,
      sectionCount: Math.max(1, chapters.size),
      lineCount: contentLines.length,
    });
  }

  return result;
}

export function getRegisteredBook(bookId: string): RegisteredSampleMeta | null {
  const sample = sampleMetaMap.get(bookId);
  if (sample) return sample;

  const stored = lineStore.get(bookId);
  if (!stored) return null;

  const chapterMap = new Map<string, Array<{ id: string; ordinal: number; text: string }>>();
  for (const line of stored.lines) {
    const trimmed = line.text.trim();
    if (!trimmed || trimmed.startsWith('## ')) continue;
    const list = chapterMap.get(line.chapter) ?? [];
    list.push({ id: line.id, ordinal: line.ordinal, text: line.text });
    chapterMap.set(line.chapter, list);
  }

  const sections: BookSectionView[] = [...chapterMap.entries()].map(([title, lines], idx) => ({
    id: `${stored.bookId}#${idx + 1}`,
    title,
    lines,
  }));

  return {
    bookId: stored.bookId,
    title: stored.title,
    author: stored.author,
    lang: stored.lang,
    source: stored.source,
    sectionCount: sections.length,
    lineCount: sections.reduce((sum, s) => sum + s.lines.length, 0),
    sections,
  };
}

export function getSampleContentFingerprint(): string {
  const ids = [...sampleMetaMap.keys()].sort().join(',');
  return computeContentHash(ids).slice(0, 12);
}
