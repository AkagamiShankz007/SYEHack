import type { BookLine } from '../../../packages/contracts/index.ts';

export interface EpisodeChapter {
  chapterNumber: number;
  title: string;
  lineCount: number;
  startOrdinal: number;
  endOrdinal: number;
}

export interface EpisodePlan {
  bookId: string;
  chaptersPerDay: number;
  currentChapter: number;
  cliffhangerAt: number;
  resumeAt: string;
  resumeLabel: string;
  tomorrowTeaser: string;
  chapters: EpisodeChapter[];
}

export interface SpoilerSafeRecap {
  bookId: string;
  upToOrdinal: number;
  script: string;
  source: 'sarvam-105b' | 'extractive-fallback';
  audioStatus: 'ready' | 'text-fallback';
}

export function buildEpisodePlan(
  bookId: string,
  lines: BookLine[],
  chaptersPerDay = 1,
  currentChapter = 1,
  now = new Date(),
): EpisodePlan {
  const safePace = Math.max(1, Math.min(5, Math.floor(chaptersPerDay)));
  const chapterMap = new Map<string, BookLine[]>();
  for (const line of lines) {
    const list = chapterMap.get(line.chapter) ?? [];
    list.push(line);
    chapterMap.set(line.chapter, list);
  }

  const chapters: EpisodeChapter[] = Array.from(chapterMap.entries()).map(([title, chLines], idx) => ({
    chapterNumber: idx + 1,
    title,
    lineCount: chLines.length,
    startOrdinal: chLines[0]?.ordinal ?? 1,
    endOrdinal: chLines[chLines.length - 1]?.ordinal ?? 1,
  }));

  const activeIndex = Math.max(0, Math.min(chapters.length - 1, currentChapter - 1));
  const activeChapter = chapters[activeIndex];
  const nextChapter = chapters[activeIndex + 1];

  const cliffhangerAt = activeChapter ? activeChapter.endOrdinal : lines.length;
  const resumeDate = new Date(now.getTime() + 6 * 60 * 60 * 1000);

  const nextFirstLine = nextChapter
    ? lines.find((l) => l.ordinal === nextChapter.startOrdinal)?.text
    : undefined;

  const tomorrowTeaser = nextChapter
    ? `Next in ${nextChapter.title}: "${(nextFirstLine ?? '').slice(0, 72)}..."`
    : 'Final chapter reached — ready for full-book recall.';

  return {
    bookId,
    chaptersPerDay: safePace,
    currentChapter: activeIndex + 1,
    cliffhangerAt,
    resumeAt: resumeDate.toISOString(),
    resumeLabel: 'Come back in 6 h',
    tomorrowTeaser,
    chapters,
  };
}

/**
 * F32: Generates a spoiler-safe "Previously On..." recap strictly from lines
 * at or before `upToOrdinal` (never leaks future chapters).
 */
export function buildSpoilerSafeRecap(
  bookId: string,
  lines: BookLine[],
  upToOrdinal: number,
): SpoilerSafeRecap {
  const seenLines = lines.filter((l) => l.ordinal <= upToOrdinal);
  if (seenLines.length === 0) {
    return {
      bookId,
      upToOrdinal,
      script: 'No lines read yet. Open Chapter 1 to start your first episode.',
      source: 'extractive-fallback',
      audioStatus: 'text-fallback',
    };
  }

  const opener = seenLines[0].text;
  const closer = seenLines[seenLines.length - 1].text;
  const script =
    seenLines.length === 1
      ? `Previously: ${opener}`
      : `Previously: ${opener} Where you stopped: ${closer}`;

  return {
    bookId,
    upToOrdinal,
    script,
    source: 'extractive-fallback',
    audioStatus: 'text-fallback',
  };
}
