/**
 * Acoustic-weighted FSRS-7 scheduler (F17) — pure and deterministic.
 * Same input always yields the exact same schedule.
 *
 * Formulas from team brief:
 *   f  = clamp(1 - 0.45 * hesit, 0.55, 1.0)
 *   s' = s * 0.45^(0.5 * d)     (simplified stability update when hesitant)
 *   due pulled up to 1.5x sooner when hesitant (interval * f, floor 0.55 => ~1.8x, capped at 1/1.5).
 */

export interface WordTimingSample {
  word: string;
  startMs: number;
  endMs: number;
}

export interface HesitationMetrics {
  pauseRatio: number; // share of gaps > 350 ms
  fillerRate: number; // share of filler words
  dropRate: number;   // 0..1 share of expected words missing
  hesit: number;      // combined 0..1 acoustic hesitation feature
}

export interface FsrsLineState {
  lineId: string;
  stability: number;     // days
  difficulty: number;    // 0..1 normalized difficulty
  reps: number;
  lapses: number;
  hesitFactor: number;   // f in [0.55, 1.0]
  intervalDays: number;
  dueAt: string;         // ISO timestamp
  lastReviewedAt: string;
}

const FILLER_WORDS = new Set(['um', 'uh', 'er', 'ah', 'erm', 'hmm', 'like', 'basically', 'actually']);
const PAUSE_THRESHOLD_MS = 350;
const MIN_HESIT_FACTOR = 0.55;
const MAX_PULL_MULTIPLIER = 1.5;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Derive normalized hesitation score [0..1] from Saaras word timings.
 * Pure — works identically with real or synthetic timing frames.
 */
export function computeHesitation(
  timings: WordTimingSample[],
  expectedWordCount?: number,
): HesitationMetrics {
  if (timings.length === 0) {
    return { pauseRatio: 0, fillerRate: 0, dropRate: 0, hesit: 0 };
  }

  let longPauses = 0;
  let gapCount = 0;
  for (let i = 1; i < timings.length; i += 1) {
    const gap = timings[i].startMs - timings[i - 1].endMs;
    if (gap >= 0) {
      gapCount += 1;
      if (gap > PAUSE_THRESHOLD_MS) longPauses += 1;
    }
  }
  const pauseRatio = gapCount === 0 ? 0 : longPauses / gapCount;

  let fillers = 0;
  for (const sample of timings) {
    const clean = sample.word.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (FILLER_WORDS.has(clean)) fillers += 1;
  }
  const fillerRate = fillers / timings.length;

  let dropRate = 0;
  if (typeof expectedWordCount === 'number' && expectedWordCount > 0) {
    dropRate = clamp((expectedWordCount - timings.length) / expectedWordCount, 0, 1);
  }

  const hesit = clamp(0.5 * pauseRatio + 0.25 * fillerRate + 0.25 * dropRate, 0, 1);
  return {
    pauseRatio: round3(pauseRatio),
    fillerRate: round3(fillerRate),
    dropRate: round3(dropRate),
    hesit: round3(hesit),
  };
}

/** Acoustic hesitation factor: f = clamp(1 - 0.45 * hesit, 0.55, 1.0). */
export function computeHesitFactor(hesit: number): number {
  const safeHesit = clamp(hesit, 0, 1);
  return round3(clamp(1 - 0.45 * safeHesit, MIN_HESIT_FACTOR, 1.0));
}

/** Simplified FSRS-7 acoustic stability update: s' = s * 0.45^(0.5 * d). */
export function updateStability(stability: number, difficulty: number): number {
  const s = Math.max(0.1, Number.isFinite(stability) ? stability : 1.0);
  const d = clamp(difficulty, 0, 1);
  return round3(Math.max(0.1, s * Math.pow(0.45, 0.5 * d)));
}

/**
 * Pure schedule update for a single recalled line.
 * When recalled cleanly (recalled=true, hesit=0), interval grows steadily.
 * When hesitant, due date is pulled up to 1.5x sooner.
 */
export function scheduleLine(input: {
  lineId: string;
  prev?: Pick<FsrsLineState, 'stability' | 'difficulty' | 'reps' | 'lapses'>;
  recalled: boolean;
  hesit?: number;
  nowIso?: string;
}): FsrsLineState {
  const now = input.nowIso ? new Date(input.nowIso) : new Date();
  const prevStability = input.prev?.stability ?? 1.0;
  const prevDifficulty = input.prev?.difficulty ?? 0.35;
  const prevReps = input.prev?.reps ?? 0;
  const prevLapses = input.prev?.lapses ?? 0;

  const hesit = clamp(input.hesit ?? 0, 0, 1);
  const f = computeHesitFactor(hesit);

  let nextStability: number;
  let nextDifficulty: number;
  let nextReps: number;
  let nextLapses: number;

  if (!input.recalled) {
    nextLapses = prevLapses + 1;
    nextReps = 0;
    nextDifficulty = round3(clamp(prevDifficulty + 0.15, 0, 1));
    nextStability = updateStability(prevStability, Math.max(0.6, nextDifficulty));
  } else {
    nextReps = prevReps + 1;
    nextLapses = prevLapses;
    nextDifficulty = round3(clamp(prevDifficulty + 0.1 * hesit - 0.05 * (1 - hesit), 0.1, 1));
    // First recall schedules 1 day, second ~3 days, then scales smoothly with stability & f.
    const growth = prevReps === 0 ? 1 : prevReps === 1 ? 3 : prevStability * (1 + 1.2 * (1 - nextDifficulty));
    const baseStability = Math.max(1.0, growth);
    nextStability = round3(hesit > 0 ? baseStability * f : baseStability);
  }

  // Pull due date up to 1.5x sooner when hesitant (never below interval / 1.5).
  const pullFactor = Math.max(1 / MAX_PULL_MULTIPLIER, f);
  const rawInterval = input.recalled ? nextStability : Math.max(0.25, nextStability * 0.5);
  const intervalDays = round3(Math.max(0.25, rawInterval * (input.recalled ? pullFactor : 1)));

  const dueMs = now.getTime() + Math.round(intervalDays * 24 * 60 * 60 * 1000);

  return {
    lineId: input.lineId,
    stability: nextStability,
    difficulty: nextDifficulty,
    reps: nextReps,
    lapses: nextLapses,
    hesitFactor: f,
    intervalDays,
    dueAt: new Date(dueMs).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

/** Count lines due at or before referenceIso (feeds every screen). */
export function countDueLines(states: FsrsLineState[], referenceIso?: string): number {
  const refMs = (referenceIso ? new Date(referenceIso) : new Date()).getTime();
  return states.filter((s) => new Date(s.dueAt).getTime() <= refMs).length;
}
