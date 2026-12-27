import { lineStore } from './lineStore.ts';
import { metrics } from './metrics.ts';
import { getReturningSnapshot } from './returning.ts';
import { sessionManager } from './session.ts';

export interface WeeklyRetentionReport {
  generatedAt: string;
  windowDays: number;
  booksStored: number;
  totalLinesStored: number;
  sessionsTracked: number;
  linesInked: number;
  linesAmber: number;
  linesBlank: number;
  retentionRatio: number; // inked / (inked + amber + blank) when > 0
  avgHesit: number | null;
  ingestP95Ms: number;
  wsDrops: number;
}

/**
 * F38 — Scheduled aggregation over live session and lineStore data.
 * Never fabricates numbers: every field traces directly to measured server state.
 */
export function buildWeeklyRetentionReport(): WeeklyRetentionReport {
  const books = lineStore.list();
  const sessions = sessionManager.list();
  const snap = metrics.snapshot();

  let linesInked = 0;
  let linesAmber = 0;
  let linesBlank = 0;
  const hesitSamples: number[] = [];

  for (const s of sessions) {
    const ret = getReturningSnapshot(s.id);
    if (ret) {
      linesInked += ret.inkedCount;
      linesAmber += ret.amberCount;
      linesBlank += ret.blankCount;
      if (ret.lastHesitation) hesitSamples.push(ret.lastHesitation.hesit);
    } else {
      for (const state of Object.values(s.lineStates)) {
        if (state === 'inked') linesInked += 1;
        else if (state === 'amber') linesAmber += 1;
        else if (state === 'blank') linesBlank += 1;
      }
    }
  }

  const denominator = linesInked + linesAmber + linesBlank;
  const retentionRatio =
    denominator > 0 ? Math.round((linesInked / denominator) * 1000) / 1000 : 0;
  const avgHesit =
    hesitSamples.length > 0
      ? Math.round((hesitSamples.reduce((a, b) => a + b, 0) / hesitSamples.length) * 1000) / 1000
      : null;

  return {
    generatedAt: new Date().toISOString(),
    windowDays: 7,
    booksStored: books.length,
    totalLinesStored: books.reduce((sum, b) => sum + b.lines.length, 0),
    sessionsTracked: sessions.length,
    linesInked,
    linesAmber,
    linesBlank,
    retentionRatio,
    avgHesit,
    ingestP95Ms: snap.latency.ingest.p95Ms,
    wsDrops: snap.wsDrops,
  };
}
