import { createHash } from 'node:crypto';
import { IntakeError } from './intake.ts';

export interface KindleClipping {
  bookTitle: string;
  meta: string;
  body: string;
  kind: 'highlight' | 'note' | 'bookmark';
  isRtl: boolean;
}

export interface ParsedKindleResult {
  title: string;
  text: string;
  clipCount: number;
  droppedDuplicates: number;
  droppedEmptyOrBookmarks: number;
  clippings: KindleClipping[];
}

const BIDI_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const ARABIC_SCRIPT = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/;

function stripBidiAndBom(value: string): string {
  return value.replace(/^\uFEFF/, '').replace(BIDI_MARKS, '');
}

function classifyMeta(meta: string): KindleClipping['kind'] {
  const lower = meta.toLowerCase();
  if (lower.includes('bookmark') || meta.includes('إشارة مرجعية')) return 'bookmark';
  if (lower.includes('note') || meta.includes('ملاحظتك')) return 'note';
  return 'highlight';
}

function normalizeForDedupe(body: string): string {
  return stripBidiAndBom(body)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tolerant Kindle `My Clippings.txt` parser (F6 completion):
 * - Handles CRLF/LF, BOM, and Unicode bidi marks
 * - Handles 12/29/14/24/36/48-line export variants (highlights, notes, bookmarks)
 * - Deduplicates repeated entries from duplicate-session exports
 * - Preserves Arabic/RTL book titles and clipping bodies faithfully
 */
export function parseKindleClippings(raw: string): ParsedKindleResult {
  const cleaned = stripBidiAndBom(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleaned
    .split(/^={5,}\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    throw new IntakeError(
      'CORRUPT_KINDLE',
      'Could not find any Kindle clipping entries (expected ========== separators).',
      422,
    );
  }

  const seenHashes = new Set<string>();
  const clippings: KindleClipping[] = [];
  let detectedTitle = 'Kindle Clippings';
  let droppedDuplicates = 0;
  let droppedEmptyOrBookmarks = 0;

  for (const block of blocks) {
    const rawLines = block.split('\n').map((l) => stripBidiAndBom(l).trim());
    const nonEmpty = rawLines.filter(Boolean);
    if (nonEmpty.length < 2) {
      droppedEmptyOrBookmarks += 1;
      continue;
    }

    const bookTitle = nonEmpty[0];
    const meta = nonEmpty[1];
    const kind = classifyMeta(meta);
    if (detectedTitle === 'Kindle Clippings' && bookTitle) {
      detectedTitle = bookTitle;
    }

    if (kind === 'bookmark') {
      droppedEmptyOrBookmarks += 1;
      continue;
    }

    // Body may start after a blank separator line (standard 4-line entry) or directly on line 3.
    const metaIdx = rawLines.findIndex((l) => l === meta);
    const bodyLines = rawLines
      .slice(metaIdx >= 0 ? metaIdx + 1 : 2)
      .filter((l) => l.length > 0);
    const body = bodyLines.join(' ').trim();

    if (!body) {
      droppedEmptyOrBookmarks += 1;
      continue;
    }

    const normalized = normalizeForDedupe(body);
    const hash = createHash('sha256').update(normalized).digest('hex');
    if (seenHashes.has(hash)) {
      droppedDuplicates += 1;
      continue;
    }
    seenHashes.add(hash);

    clippings.push({
      bookTitle,
      meta,
      body,
      kind,
      isRtl: ARABIC_SCRIPT.test(bookTitle) || ARABIC_SCRIPT.test(body),
    });
  }

  if (clippings.length === 0) {
    throw new IntakeError(
      'EMPTY_CONTENT',
      'Kindle clippings file contained no non-empty highlight passages.',
      422,
    );
  }

  return {
    title: detectedTitle,
    text: clippings.map((c) => c.body).join('\n'),
    clipCount: clippings.length,
    droppedDuplicates,
    droppedEmptyOrBookmarks,
    clippings,
  };
}

/** Generate a deterministic Kindle export with N total lines (for 12/14/24/29/36/48-line edge tests). */
function buildVariantExport(targetLines: number): string {
  const lines: string[] = [];
  let entry = 1;
  while (lines.length + 5 <= targetLines) {
    lines.push(
      'The Old Ledger (Edge Fixture)',
      `- Your Highlight on page ${entry} | Added on Saturday, December 26, 2026`,
      '',
      `Passage number ${entry} was saved cleanly for recall.`,
      '==========',
    );
    entry += 1;
  }
  // Pad remaining lines cleanly with trailing blank or truncated bookmark lines.
  while (lines.length < targetLines) {
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Shared edge-case corpus (Akhilesh -> Chiranth handoff per Dec 26 brief).
 */
export const KINDLE_EDGE_CORPUS = {
  variant12Lines: buildVariantExport(12),
  variant14Lines: buildVariantExport(14),
  variant24Lines: buildVariantExport(24),
  variant29Lines: buildVariantExport(29),
  variant36Lines: buildVariantExport(36),
  variant48Lines: buildVariantExport(48),
  duplicateSession: [
    'Cabuliwallah (Rabindranath Tagore)',
    '- Your Highlight on Location 12-15 | Added on Friday, December 25, 2026',
    '',
    'My five-year-old daughter Mini cannot live without chattering.',
    '==========',
    'Cabuliwallah (Rabindranath Tagore)',
    '- Your Highlight on Location 12-15 | Added on Saturday, December 26, 2026',
    '',
    'My five-year-old daughter   Mini cannot live without chattering.',
    '==========',
    'Cabuliwallah (Rabindranath Tagore)',
    '- Your Bookmark on Location 18 | Added on Saturday, December 26, 2026',
    '',
    '',
    '==========',
    'Cabuliwallah (Rabindranath Tagore)',
    '- Your Note on Location 22 | Added on Saturday, December 26, 2026',
    '',
    'Notice the brass bell motif returning.',
    '==========',
  ].join('\n'),
  arabicExport: [
    '\uFEFF\u200fكتاب الذاكرة (مثال)',
    '- إبرازك في الصفحة ١٢ | أضيف يوم السبت',
    '',
    'القراءة الهادئة تساعد على استعادة السطور بدقة.',
    '==========',
    'كتاب الذاكرة (مثال)',
    '- إشارة مرجعية في الصفحة ١٥ | أضيف يوم السبت',
    '',
    '',
    '==========',
    'كتاب الذاكرة (مثال)',
    '- ملاحظتك في الصفحة ١٨ | أضيف يوم السبت',
    '',
    'هذا المقطع مكرر لاختبار التنقية.',
    '==========',
    'كتاب الذاكرة (مثال)',
    '- ملاحظتك في الصفحة ١٨ | أضيف يوم السبت',
    '',
    'هذا المقطع مكرر لاختبار التنقية.',
    '==========',
  ].join('\n'),
};
