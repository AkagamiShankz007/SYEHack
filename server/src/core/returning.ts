import type { LineState, MarkResult } from '../../../packages/contracts/index.ts';
import type { SaarasWordTiming } from '../sarvam/stt.ts';
import { computeHesitationMetrics, type HesitationMetrics } from './hesitation.ts';
import { lineStore } from './lineStore.ts';
import { sessionManager } from './session.ts';

export interface ReturningLineEntry {
  lineId: string;
  ordinal: number;
  chapter: string;
  text: string;
  state: LineState;
  lastProb: number | null;
  lastLabel: MarkResult['label'] | null;
  evidence?: string;
  dueAt: string | null;
  hesit: number | null;
}

export interface ReturningSnapshot {
  sessionId: string;
  bookId: string;
  lines: ReturningLineEntry[];
  blankCount: number;
  inkedCount: number;
  amberCount: number;
  lastHesitation: HesitationMetrics | null;
  updatedAt: string;
}

const snapshots = new Map<string, ReturningSnapshot>();

function getOrInitSnapshot(sessionId: string, bookId: string): ReturningSnapshot {
  const existing = snapshots.get(sessionId);
  if (existing && existing.bookId === bookId) return existing;

  const bookLines = lineStore.getLines(bookId);
  const lines: ReturningLineEntry[] = bookLines.map((line) => ({
    lineId: line.id,
    ordinal: line.ordinal,
    chapter: line.chapter,
    text: line.text,
    state: 'unread',
    lastProb: null,
    lastLabel: null,
    dueAt: null,
    hesit: null,
  }));

  const created: ReturningSnapshot = {
    sessionId,
    bookId,
    lines,
    blankCount: 0,
    inkedCount: 0,
    amberCount: 0,
    lastHesitation: null,
    updatedAt: new Date().toISOString(),
  };
  snapshots.set(sessionId, created);
  return created;
}

function recount(snap: ReturningSnapshot): void {
  snap.blankCount = snap.lines.filter((l) => l.state === 'blank').length;
  snap.inkedCount = snap.lines.filter((l) => l.state === 'inked').length;
  snap.amberCount = snap.lines.filter((l) => l.state === 'amber').length;
  snap.updatedAt = new Date().toISOString();
}

export function getReturningSnapshot(sessionId: string): ReturningSnapshot | undefined {
  return snapshots.get(sessionId);
}

/**
 * F12 — Blank lines selected for recall and push WS `line_state` events.
 */
export function blankLinesForRecall(input: {
  sessionId: string;
  bookId: string;
  lineIds?: string[];
  dueAtByLineId?: Record<string, string>;
}): ReturningSnapshot {
  const snap = getOrInitSnapshot(input.sessionId, input.bookId);
  const targetSet =
    input.lineIds && input.lineIds.length > 0 ? new Set(input.lineIds) : null;

  for (const entry of snap.lines) {
    if (!targetSet || targetSet.has(entry.lineId)) {
      entry.state = 'blank';
      if (input.dueAtByLineId?.[entry.lineId]) {
        entry.dueAt = input.dueAtByLineId[entry.lineId];
      }
      sessionManager.emit(input.sessionId, 'line_state', {
        lineId: entry.lineId,
        state: 'blank',
        dueAt: entry.dueAt,
      });
    }
  }
  recount(snap);
  return snap;
}

/**
 * F12 + F16 — Apply spoken recall marks (from Chiranth's /api/mark contract) and
 * raw Saaras word timings, update line ink/amber/blank state, and broadcast over WS.
 */
export function applyReturningMarks(input: {
  sessionId: string;
  bookId: string;
  marks: MarkResult[];
  words?: SaarasWordTiming[];
  dueAtByLineId?: Record<string, string>;
}): ReturningSnapshot {
  const snap = getOrInitSnapshot(input.sessionId, input.bookId);
  const expectedText = snap.lines
    .filter((l) => input.marks.some((m) => m.lineId === l.lineId))
    .map((l) => l.text)
    .join(' ');

  const hesitMetrics = input.words
    ? computeHesitationMetrics(input.words, expectedText)
    : null;
  if (hesitMetrics) {
    snap.lastHesitation = hesitMetrics;
    sessionManager.emit(input.sessionId, 'word_timings', {
      source: 'saaras-v4',
      words: input.words,
      hesit: hesitMetrics.hesit,
      pauseRatio: hesitMetrics.pauseRatio,
      fillerRate: hesitMetrics.fillerRate,
      dropRate: hesitMetrics.dropRate,
    });
  }

  for (const mark of input.marks) {
    const entry = snap.lines.find((l) => l.lineId === mark.lineId);
    if (!entry) continue;
    entry.lastProb = mark.prob;
    entry.lastLabel = mark.label;
    entry.evidence = mark.evidence;
    if (hesitMetrics) entry.hesit = hesitMetrics.hesit;
    if (input.dueAtByLineId?.[mark.lineId]) {
      entry.dueAt = input.dueAtByLineId[mark.lineId];
    }

    if (mark.label === 'ink') {
      entry.state = 'inked';
      sessionManager.emit(input.sessionId, 'ink', {
        lineId: entry.lineId,
        prob: mark.prob,
        evidence: mark.evidence,
        dueAt: entry.dueAt,
      });
    } else if (mark.label === 'amber') {
      entry.state = 'amber';
      sessionManager.emit(input.sessionId, 'line_state', {
        lineId: entry.lineId,
        state: 'amber',
        prob: mark.prob,
        evidence: mark.evidence,
      });
    } else {
      entry.state = 'spoken';
      sessionManager.emit(input.sessionId, 'line_state', {
        lineId: entry.lineId,
        state: 'spoken',
        prob: mark.prob,
      });
    }
  }

  recount(snap);
  return snap;
}

export function clearReturningSnapshots(): void {
  snapshots.clear();
}
