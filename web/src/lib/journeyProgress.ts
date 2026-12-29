import type { BookLine } from '../../../packages/contracts/index.ts';
import sampleBook from '../../../content/books/panchatantra-lion-hare.json';
import { getActiveBook } from './activeBook.ts';

export interface JourneyNode {
  index: number;
  id: string;
  title: string;
  chapter: string;
  lines: BookLine[];
  fullText: string;
}

export interface JourneyProgressState {
  xp: number;
  streakDays: number;
  hearts: number;
  completedIds: string[];
  lastDoneDate: string | null;
}

const PROGRESS_KEY = 'kb_journey_progress_v1';

function todayIso(offsetDays = 0): string {
  // IST calendar day (UTC+05:30)
  const istMs = Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function loadJourneyProgress(): JourneyProgressState {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<JourneyProgressState>;
      const lastDone = typeof parsed.lastDoneDate === 'string' ? parsed.lastDoneDate : null;
      const rawStreak = typeof parsed.streakDays === 'number' ? parsed.streakDays : 0;
      const today = todayIso(0);
      const yesterday = todayIso(-1);
      const activeStreak = lastDone === today || lastDone === yesterday ? rawStreak : 0;
      return {
        xp: typeof parsed.xp === 'number' ? parsed.xp : 0,
        streakDays: activeStreak,
        hearts: 0,
        completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
        lastDoneDate: lastDone,
      };
    }
  } catch {
    // Ignore storage read errors.
  }
  return { xp: 0, streakDays: 0, hearts: 0, completedIds: [], lastDoneDate: null };
}

export function saveJourneyProgress(next: JourneyProgressState): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors.
  }
}

export function markChapterCompleted(chapterId: string, earnedXp = 0): JourneyProgressState {
  const prev = loadJourneyProgress();
  const today = todayIso(0);
  const yesterday = todayIso(-1);
  const completedIds = prev.completedIds.includes(chapterId)
    ? prev.completedIds
    : [...prev.completedIds, chapterId];
  const streakDays =
    prev.lastDoneDate === today
      ? Math.max(1, prev.streakDays)
      : prev.lastDoneDate === yesterday
        ? prev.streakDays + 1
        : 1;

  const next: JourneyProgressState = {
    xp: prev.xp + Math.max(0, earnedXp),
    streakDays,
    hearts: 0,
    completedIds,
    lastDoneDate: today,
  };
  saveJourneyProgress(next);
  return next;
}

export function getSampleBook(): { bookId: string; title: string; author: string; lines: BookLine[] } {
  const lines: BookLine[] = [];
  let ordinal = 0;
  for (const section of sampleBook.sections) {
    const rawLines = section.text.split('\n').map((s) => s.trim()).filter(Boolean);
    for (const text of rawLines) {
      lines.push({
        id: `${sampleBook.bookId}-${ordinal}`,
        ordinal,
        chapter: section.chapter,
        text,
        lang: 'en',
      });
      ordinal += 1;
    }
  }
  return {
    bookId: sampleBook.bookId,
    title: sampleBook.title,
    author: sampleBook.author,
    lines,
  };
}

const TITLE_OVERRIDES_KEY = 'kb_book_titles_v1';

const HEADING_STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'when', 'while', 'where',
  'with', 'without', 'from', 'into', 'onto', 'upon', 'about', 'after', 'before', 'over',
  'under', 'near', 'through', 'during', 'until', 'for', 'of', 'in', 'on', 'at', 'to', 'by',
  'as', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had',
  'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might',
  'must', 'he', 'him', 'his', 'she', 'her', 'hers', 'they', 'them', 'their', 'we', 'us',
  'our', 'you', 'your', 'it', 'its', 'this', 'that', 'these', 'those', 'one', 'two', 'three',
  'some', 'any', 'all', 'very', 'just', 'only', 'also', 'even', 'more', 'most', 'such',
  'said', 'told', 'went', 'came', 'got', 'made', 'took', 'saw', 'knew', 'know', 'knows',
  'felt', 'feel', 'feels', 'back', 'there', 'here', 'now', 'still', 'once', 'long', 'time',
  'away', 'like', 'down', 'out', 'up', 'never', 'always', 'every', 'ever', 'much', 'many',
  'something', 'anything', 'nothing', 'everything', 'because', 'thought', 'think', 'thinks',
  'looked', 'look', 'looks', 'turned', 'turn', 'started', 'start', 'wanted', 'want', 'wants',
  'called', 'call', 'asked', 'ask', 'replied', 'began', 'begin', 'became', 'become', 'again',
  'really', 'maybe', 'little', 'great', 'first', 'second', 'third', 'people', 'person',
  'moment', 'years', 'year', 'later', 'finally', 'suddenly', 'quietly', 'slowly', 'quickly',
  'happened', 'happen', 'seemed', 'seem', 'inside', 'outside', 'around', 'across', 'between',
  'toward', 'towards', 'enough', 'whole', 'other', 'another', 'things', 'thing', 'kept', 'keep',
  'give', 'gave', 'goes', 'gone', 'going', 'make', 'makes', 'making', 'come', 'coming', 'left',
  'leave', 'right', 'good', 'best', 'better', 'well', 'both', 'each', 'same', 'next', 'last',
  'own', 'yet', 'too', 'soon', 'already', 'almost', 'together', 'alone', 'small', 'large',
  'hard', 'soft', 'high', 'deep', 'dark', 'old', 'new', 'young', 'day', 'days', 'way', 'ways',
  'part', 'chapter', 'section', 'story', 'told', 'says', 'saying', 'told', 'heard', 'hear',
  'find', 'found', 'show', 'showed', 'mean', 'meant', 'used', 'using', 'work', 'worked', 'need',
  'needed', 'try', 'tried', 'trying', 'stop', 'stopped', 'live', 'lived', 'move', 'moved',
]);

/** Remove all punctuation and markdown symbols from a title or heading. */
export function stripTitlePunctuation(raw: string): string {
  return raw
    .replace(/[*_`~#>|[\]{}()]+/g, ' ')
    .replace(/[:;.,!?'"“”‘’/\\—–-]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadCustomBookTitles(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TITLE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getCustomBookTitle(bookId: string): string | null {
  const all = loadCustomBookTitles();
  return typeof all[bookId] === 'string' && all[bookId].trim() ? all[bookId].trim() : null;
}

export function saveCustomBookTitle(bookId: string, nextTitle: string): string {
  const cleaned = toTitleCase(stripTitlePunctuation(nextTitle)) || 'Untitled Story';
  try {
    const all = loadCustomBookTitles();
    all[bookId] = cleaned;
    localStorage.setItem(TITLE_OVERRIDES_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors.
  }
  return cleaned;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function toTitleCase(text: string): string {
  const minor = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'by', 'with']);
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function cleanFilenameTitle(raw: string): string {
  return toTitleCase(
    stripTitlePunctuation(
      raw.replace(/\.(pdf|txt|md|epub|docx|doc|rtf|azw3|azw|mobi|png|jpe?g|webp)$/i, ''),
    ),
  );
}

function looksLikeHeading(line: string): boolean {
  const cleaned = stripTitlePunctuation(line);
  if (!cleaned) return false;
  const words = countWords(cleaned);
  if (words < 1 || words > 9 || cleaned.length > 68) return false;
  // Don't treat a full narrative sentence ending with a period as a heading.
  const trimmed = line.replace(/[*_`]+/g, '').trim();
  if (/[.!?।]$/.test(trimmed)) return false;
  return true;
}

function isGenericTitle(title: string): boolean {
  const t = stripTitlePunctuation(title).toLowerCase();
  if (!t) return true;
  if (/^(my notes|my book|untitled|untitled story|pasted text|paste|document|notes|story|text|book)$/.test(t)) return true;
  if (/\.(pdf|txt|md|epub|docx|doc|rtf|png|jpe?g|webp)$/i.test(title.trim())) return true;
  return false;
}

/**
 * Derive a clean, punctuation-free title by inspecting the whole story.
 * Prefers: user's saved custom title → explicit opening heading line → cleaned filename → global theme words.
 */
export function deriveStoryTitle(
  rawTitle: string,
  lines: Array<{ text: string }>,
  bookId?: string,
): string {
  if (bookId) {
    const custom = getCustomBookTitle(bookId);
    if (custom) return custom;
  }

  const firstLine = lines.find((l) => l.text.trim().length > 0)?.text.trim() ?? '';

  if (rawTitle && !isGenericTitle(rawTitle)) {
    const cleaned = toTitleCase(stripTitlePunctuation(rawTitle));
    if (cleaned) return cleaned;
  }

  if (firstLine && looksLikeHeading(firstLine)) {
    const cleaned = toTitleCase(stripTitlePunctuation(firstLine));
    if (cleaned) return cleaned;
  }

  if (rawTitle && /\.(pdf|txt|md|epub|docx|doc|rtf|png|jpe?g|webp)$/i.test(rawTitle)) {
    const cleaned = cleanFilenameTitle(rawTitle);
    if (cleaned.length >= 2) return cleaned;
  }

  // Whole-story theme scan when no explicit title is present.
  const freq = new Map<string, number>();
  for (const line of lines) {
    for (const raw of line.text.split(/\s+/)) {
      const token = stripTitlePunctuation(raw).toLowerCase();
      if (token.length < 4 || HEADING_STOP_WORDS.has(token)) continue;
      freq.set(token, (freq.get(token) ?? 0) + 1);
    }
  }
  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([w]) => toTitleCase(w));

  if (top.length >= 2) return `${top[0]} and the ${top[1]}`;
  if (top.length === 1) return `The ${top[0]}`;

  if (firstLine) {
    const snippet = stripTitlePunctuation(firstLine).split(/\s+/).slice(0, 4).join(' ');
    if (snippet) return toTitleCase(snippet);
  }

  return 'Untitled Story';
}

/** Tokenize a slice into clean, meaningful non-filler words. */
function extractMeaningfulTerms(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const raw of text.split(/\s+/)) {
    const cleaned = stripTitlePunctuation(raw);
    const lower = cleaned.toLowerCase();
    if (lower.length < 4 || HEADING_STOP_WORDS.has(lower)) continue;
    if (/^\d+$/.test(lower)) continue;
    counts.set(lower, (counts.get(lower) ?? 0) + 1);
  }
  return counts;
}

/** Build a clean, varied, punctuation-free heading for an auto-split part using TF-IDF distinctiveness. */
function derivePartHeading(
  slice: BookLine[],
  partIndex: number,
  totalParts: number,
  docPartFreq: Map<string, number>,
  usedKeywords: Set<string>,
): string {
  const prefix = `Part ${partIndex + 1}`;
  if (slice.length === 0) return prefix;

  const firstRaw = slice[0].text.trim();
  if (looksLikeHeading(firstRaw)) {
    const clean = toTitleCase(stripTitlePunctuation(firstRaw));
    if (clean && clean.length <= 36) {
      if (/^(chapter|part|section)\s+\d+/i.test(clean)) return clean;
      return `${prefix} ${clean}`;
    }
  }

  const combined = slice.map((l) => l.text).join(' ');
  if (partIndex === totalParts - 1 && /\bmoral\s*:/i.test(combined)) {
    return `${prefix} The Moral`;
  }

  const localFreq = extractMeaningfulTerms(combined);

  // Score words higher when they are distinctive to THIS part rather than repeated across the whole book
  // (prevents repeating the hero's name like "Rahul & ..." in every single part).
  const scored: Array<[string, number]> = [];
  for (const [term, count] of localFreq.entries()) {
    const spread = docPartFreq.get(term) ?? 1;
    // Penalize terms appearing in >60% of parts (e.g., main character name).
    if (totalParts >= 3 && spread / totalParts > 0.6) continue;
    const idf = Math.log(1 + totalParts / spread);
    const reusePenalty = usedKeywords.has(term) ? 0.35 : 1;
    scored.push([term, count * idf * reusePenalty]);
  }

  scored.sort((a, b) => b[1] - a[1]);

  const picked = scored.slice(0, 2).map(([w]) => w);
  for (const w of picked) usedKeywords.add(w);

  if (picked.length >= 2) {
    return `${prefix} ${toTitleCase(picked[0])} and ${toTitleCase(picked[1])}`;
  }
  if (picked.length === 1) {
    return `${prefix} The ${toTitleCase(picked[0])}`;
  }

  // Gentle narrative arc fallback when parts share identical vocabulary.
  const arcLabels = ['The Beginning', 'Rising Action', 'Turning Point', 'The Resolution', 'Closing Thoughts'];
  const arcIdx = Math.min(arcLabels.length - 1, Math.round((partIndex / Math.max(1, totalParts - 1)) * (arcLabels.length - 1)));
  return `${prefix} ${arcLabels[arcIdx]}`;
}

/** Decide how many substantial parts a text should split into based on total word count. */
function chooseTargetPartCount(totalWords: number): number {
  if (totalWords <= 280) return 1;
  if (totalWords <= 600) return 2;
  if (totalWords <= 1100) return 3;
  if (totalWords <= 1800) return 4;
  if (totalWords <= 2800) return 5;
  if (totalWords <= 4500) return 6;
  if (totalWords <= 7000) return 8;
  return 10;
}

/**
 * Group a book into substantial, well-named chapters / parts based on the size of the text.
 * Preserves real distinct chapter headings when present and sizable; otherwise splits evenly
 * by word count at paragraph/line boundaries and auto-names each part without repeating the hero name.
 */
export function buildChaptersFromActiveBook(): {
  bookId: string;
  bookTitle: string;
  chapters: JourneyNode[];
} {
  const active = getActiveBook();
  const source =
    active && active.lines.length > 0
      ? {
          bookId: active.bookId,
          title: active.title,
          lines: active.lines.filter((l) => l.text.trim().length > 0),
        }
      : getSampleBook();

  const bookTitle = deriveStoryTitle(source.title, source.lines, source.bookId);
  const totalWords = source.lines.reduce((sum, l) => sum + countWords(l.text), 0);

  // Check if the book already has real distinct chapter labels (and isn't just "Page 1", "Page 2" noise).
  const byChapter = new Map<string, BookLine[]>();
  for (const line of source.lines) {
    const key = line.chapter?.trim() || 'Reading Part';
    const arr = byChapter.get(key) ?? [];
    arr.push(line);
    byChapter.set(key, arr);
  }

  const entries = [...byChapter.entries()];
  const hasRealChapters =
    entries.length >= 2 &&
    entries.every(([label, chLines]) => {
      if (/^page\s+\d+$/i.test(label)) return false;
      const words = chLines.reduce((sum, l) => sum + countWords(l.text), 0);
      return words >= 80;
    });

  const chapters: JourneyNode[] = [];

  if (hasRealChapters) {
    for (const [chapter, chapterLines] of entries) {
      const idx = chapters.length;
      const cleanLabel = toTitleCase(stripTitlePunctuation(chapter));
      chapters.push({
        index: idx,
        id: `${source.bookId}-ch-${idx}`,
        title: cleanLabel.length > 34 ? `Part ${idx + 1} ${cleanLabel.slice(0, 22).trim()}` : cleanLabel,
        chapter: cleanLabel,
        lines: chapterLines,
        fullText: chapterLines.map((l) => l.text).join('\n'),
      });
    }
  } else {
    const targetParts = Math.min(source.lines.length, chooseTargetPartCount(totalWords));
    if (targetParts <= 1) {
      const heading = toTitleCase(stripTitlePunctuation(bookTitle)) || 'Part 1';
      chapters.push({
        index: 0,
        id: `${source.bookId}-part-0`,
        title: heading,
        chapter: bookTitle,
        lines: source.lines,
        fullText: source.lines.map((l) => l.text).join('\n'),
      });
    } else {
      // Split evenly by word count at whole-line boundaries so every part is substantial.
      const buckets: BookLine[][] = [];
      let current: BookLine[] = [];
      let currentWords = 0;
      let consumedWords = 0;

      for (let i = 0; i < source.lines.length; i += 1) {
        const line = source.lines[i];
        const w = countWords(line.text);
        const remainingLines = source.lines.length - i;
        const remainingParts = targetParts - buckets.length;
        const targetPerRemaining = remainingParts > 0 ? (totalWords - consumedWords) / remainingParts : totalWords;

        if (
          current.length > 0 &&
          remainingParts > 1 &&
          currentWords >= targetPerRemaining * 0.78 &&
          remainingLines >= remainingParts - 1
        ) {
          buckets.push(current);
          current = [];
          currentWords = 0;
        }

        current.push(line);
        currentWords += w;
        consumedWords += w;
      }
      if (current.length > 0) buckets.push(current);

      // Compute how many parts each word appears in so distinctive words win over hero names.
      const docPartFreq = new Map<string, number>();
      for (const slice of buckets) {
        const terms = extractMeaningfulTerms(slice.map((l) => l.text).join(' '));
        for (const term of terms.keys()) {
          docPartFreq.set(term, (docPartFreq.get(term) ?? 0) + 1);
        }
      }

      const usedKeywords = new Set<string>();
      for (let i = 0; i < buckets.length; i += 1) {
        const slice = buckets[i];
        const heading = derivePartHeading(slice, i, buckets.length, docPartFreq, usedKeywords);
        const wordsInPart = slice.reduce((sum, l) => sum + countWords(l.text), 0);
        chapters.push({
          index: i,
          id: `${source.bookId}-part-${i}`,
          title: heading,
          chapter: `${heading} (${wordsInPart} words)`,
          lines: slice,
          fullText: slice.map((l) => l.text).join('\n'),
        });
      }
    }
  }

  return {
    bookId: source.bookId,
    bookTitle,
    chapters: chapters.slice(0, 12),
  };
}
