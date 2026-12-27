import { createHash } from 'node:crypto';
import type { BookLine } from '../../../packages/contracts/index.ts';

/**
 * Deterministic module builder (WP4).
 * Groups consecutive lines into 200-300-word modules, breaking on chapter headings and blank lines.
 */

export interface BookModule {
  id: string;
  bookId: string;
  index: number;
  chapter: string;
  wordCount: number;
  lines: BookLine[];
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function buildModules(
  bookId: string,
  lines: BookLine[],
  minWords = 200,
  maxWords = 300,
): BookModule[] {
  if (lines.length === 0) return [];
  const modules: BookModule[] = [];
  let current: BookLine[] = [];
  let currentWords = 0;
  let currentChapter = lines[0].chapter;

  const flush = () => {
    if (current.length === 0) return;
    const index = modules.length;
    const hash = createHash('sha256')
      .update(`${bookId}:${index}:${current.map((l) => l.id).join(',')}`)
      .digest('hex')
      .slice(0, 12);
    modules.push({
      id: `mod-${hash}`,
      bookId,
      index,
      chapter: currentChapter,
      wordCount: currentWords,
      lines: current,
    });
    current = [];
    currentWords = 0;
  };

  for (const line of lines) {
    const wc = countWords(line.text);
    const chapterChanged = line.chapter !== currentChapter && current.length > 0;
    const exceedsMax = currentWords > 0 && currentWords + wc > maxWords;
    const cleanBreak = line.text.trim() === '' && currentWords >= minWords;

    if (chapterChanged || exceedsMax || cleanBreak) {
      flush();
      currentChapter = line.chapter;
    }
    current.push(line);
    currentWords += wc;
  }
  flush();
  return modules;
}
