import type { SaarasWordTiming } from '../sarvam/stt.ts';

export interface HesitationSegment {
  word: string;
  startMs: number;
  endMs: number;
  gapBeforeMs: number;
  isLongPause: boolean;
  isFiller: boolean;
  intensity: number; // 0..1 for heatmap paint
}

export interface HesitationMetrics {
  pauseRatio: number; // fraction of gaps > 350 ms
  fillerRate: number; // fraction of words that are fillers
  dropRate: number; // fraction of expected words missing from spoken recall
  hesit: number; // combined 0..1 acoustic hesitation feature for MarkRequest / FSRS
  longPauseCount: number;
  fillerCount: number;
  totalGaps: number;
  segments: HesitationSegment[];
}

export const LONG_PAUSE_THRESHOLD_MS = 350;

const FILLER_WORDS = new Set<string>([
  'um',
  'uh',
  'er',
  'ah',
  'hmm',
  'like',
  'basically',
  'actually',
  'matlab',
  'arre',
  'yaar',
  'मतलब',
  'अरे',
  'हम्म',
]);

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * F16 — Acoustic hesitation signal from raw Saaras v4 word timings:
 * - pause > 350 ms ratio
 * - filler rate
 * - drop-rate relative to expected book text (when provided)
 * - combined deterministic hesit score clamped to [0, 1]
 */
export function computeHesitationMetrics(
  words: SaarasWordTiming[],
  expectedText?: string,
): HesitationMetrics {
  if (words.length === 0) {
    return {
      pauseRatio: 0,
      fillerRate: 0,
      dropRate: expectedText && expectedText.trim().length > 0 ? 1 : 0,
      hesit: expectedText && expectedText.trim().length > 0 ? 0.5 : 0,
      longPauseCount: 0,
      fillerCount: 0,
      totalGaps: 0,
      segments: [],
    };
  }

  let longPauseCount = 0;
  let fillerCount = 0;
  const totalGaps = Math.max(0, words.length - 1);
  const segments: HesitationSegment[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const curr = words[i];
    const prev = i > 0 ? words[i - 1] : null;
    const gapBeforeMs = prev ? Math.max(0, curr.startMs - prev.endMs) : 0;
    const isLongPause = prev !== null && gapBeforeMs > LONG_PAUSE_THRESHOLD_MS;
    const isFiller = FILLER_WORDS.has(normalizeWord(curr.word));

    if (isLongPause) longPauseCount += 1;
    if (isFiller) fillerCount += 1;

    const pauseIntensity = isLongPause ? Math.min(1, gapBeforeMs / 1200) : gapBeforeMs / 1000;
    const intensity = Math.min(1, Math.round((pauseIntensity * 0.7 + (isFiller ? 0.35 : 0)) * 1000) / 1000);

    segments.push({
      word: curr.word,
      startMs: curr.startMs,
      endMs: curr.endMs,
      gapBeforeMs,
      isLongPause,
      isFiller,
      intensity,
    });
  }

  const pauseRatio = totalGaps > 0 ? longPauseCount / totalGaps : 0;
  const fillerRate = fillerCount / words.length;

  let dropRate = 0;
  if (expectedText && expectedText.trim().length > 0) {
    const expectedTokens = expectedText
      .split(/\s+/)
      .map(normalizeWord)
      .filter((t) => t.length > 0);
    if (expectedTokens.length > 0) {
      const spokenSet = new Set(words.map((w) => normalizeWord(w.word)).filter(Boolean));
      const matched = expectedTokens.filter((t) => spokenSet.has(t)).length;
      dropRate = Math.max(0, 1 - matched / expectedTokens.length);
    }
  }

  const rawHesit = 0.5 * pauseRatio + 0.25 * fillerRate + 0.25 * dropRate;
  const hesit = Math.min(1, Math.max(0, Math.round(rawHesit * 1000) / 1000));

  return {
    pauseRatio: Math.round(pauseRatio * 1000) / 1000,
    fillerRate: Math.round(fillerRate * 1000) / 1000,
    dropRate: Math.round(dropRate * 1000) / 1000,
    hesit,
    longPauseCount,
    fillerCount,
    totalGaps,
    segments,
  };
}
