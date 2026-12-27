import type { BookLine, LineState } from '../../../packages/contracts/index.ts';

export type FogState = 'fog' | 'partial' | 'clear';

export interface ChapterMapNode {
  chapter: string;
  order: number;
  totalLines: number;
  readLines: number;
  inkedLines: number;
  amberLines: number;
  coveragePct: number;
  fogState: FogState;
}

export interface ChapterMap {
  bookId: string;
  totalChapters: number;
  clearedChapters: number;
  nodes: ChapterMapNode[];
}

/**
 * F18 — Fog-of-war chapter map builder (pure, display-agnostic).
 * Mounted on Arjun's Progress screen.
 */
export function buildChapterMap(
  bookId: string,
  lines: BookLine[],
  statesByLineId: Record<string, LineState>,
): ChapterMap {
  const groups = new Map<string, BookLine[]>();
  for (const line of lines) {
    const list = groups.get(line.chapter) ?? [];
    list.push(line);
    groups.set(line.chapter, list);
  }

  const nodes: ChapterMapNode[] = [];
  let order = 0;
  for (const [chapter, chapterLines] of groups) {
    const totalLines = chapterLines.length;
    let readLines = 0;
    let inkedLines = 0;
    let amberLines = 0;

    for (const line of chapterLines) {
      const state = statesByLineId[line.id] ?? 'unread';
      if (state !== 'unread') readLines += 1;
      if (state === 'inked') inkedLines += 1;
      if (state === 'amber') amberLines += 1;
    }

    const coveragePct = totalLines > 0 ? Math.round((inkedLines / totalLines) * 100) : 0;
    const fogState: FogState =
      inkedLines === 0 && readLines === 0
        ? 'fog'
        : coveragePct >= 80
          ? 'clear'
          : 'partial';

    nodes.push({
      chapter,
      order,
      totalLines,
      readLines,
      inkedLines,
      amberLines,
      coveragePct,
      fogState,
    });
    order += 1;
  }

  return {
    bookId,
    totalChapters: nodes.length,
    clearedChapters: nodes.filter((n) => n.fogState === 'clear').length,
    nodes,
  };
}
