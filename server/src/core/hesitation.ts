import { cosine } from '../sarvam/embeddings.ts';
import type { SaarasWordTiming } from '../sarvam/stt.ts';
import { getSemanticProvider } from './semanticProvider.ts';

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
  fillerRate: number; // fraction of words tagged as disfluencies by Sarvam 105B
  dropRate: number; // 1 - semantic similarity/probability (never word count)
  hesit: number; // combined 0..1 acoustic hesitation feature for MarkRequest / FSRS
  longPauseCount: number;
  fillerCount: number;
  totalGaps: number;
  segments: HesitationSegment[];
  coverage: 'full' | 'pauses-only';
}

export const LONG_PAUSE_THRESHOLD_MS = 350;

/**
 * F16 / Semantic P12: Acoustic hesitation signal from real Saaras v4 word timings.
 * - pauses (> 350 ms) computed directly from word timings
 * - disfluency tagging via Sarvam 105B (never a static word list)
 * - dropRate derived from semantic similarity (1 - cosine), never word overlap
 */
export async function computeHesitationMetrics(
  words: SaarasWordTiming[],
  expectedText?: string,
  semanticProb?: number,
): Promise<HesitationMetrics> {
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
      coverage: 'pauses-only',
    };
  }

  const provider = getSemanticProvider();
  const transcript = words.map((w) => w.word).join(' ');

  // Tag disfluencies via Sarvam 105B (index-validated against words array).
  const fillerIndices = new Set<number>();
  let coverage: 'full' | 'pauses-only' = 'pauses-only';
  const judgeRes = await provider.judge<number[]>('disfluencies', {
    system:
      'Return the 0-based token indices of genuine spoken disfluencies/filler sounds (hesitations like "um", "uh", restarted syllables). ' +
      'Do NOT tag meaningful words (e.g. "like" in "I like this book" is NOT a filler). ' +
      'Return JSON: { "fillerIndices": [0, 3] }.',
    user: JSON.stringify(words.map((w, i) => ({ i, word: w.word }))),
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object') return null;
      const arr = (parsed as { fillerIndices?: unknown }).fillerIndices;
      if (!Array.isArray(arr)) return null;
      return arr.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < words.length);
    },
  });
  if (judgeRes.ok) {
    coverage = 'full';
    for (const idx of judgeRes.value) fillerIndices.add(idx);
  }

  let longPauseCount = 0;
  const totalGaps = Math.max(0, words.length - 1);
  const segments: HesitationSegment[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const curr = words[i];
    const prev = i > 0 ? words[i - 1] : null;
    const gapBeforeMs = prev ? Math.max(0, curr.startMs - prev.endMs) : 0;
    const isLongPause = prev !== null && gapBeforeMs > LONG_PAUSE_THRESHOLD_MS;
    const isFiller = fillerIndices.has(i);
    if (isLongPause) longPauseCount += 1;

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
  const fillerCount = fillerIndices.size;
  const fillerRate = coverage === 'full' ? fillerCount / words.length : 0;

  let dropRate = 0;
  if (typeof semanticProb === 'number' && Number.isFinite(semanticProb)) {
    dropRate = Math.max(0, Math.min(1, 1 - semanticProb));
  } else if (expectedText && expectedText.trim().length > 0) {
    const [qRes, dRes] = await Promise.all([
      provider.embed([transcript], 'query'),
      provider.embed([expectedText], 'document'),
    ]);
    if (qRes.ok && dRes.ok && qRes.vectors[0] && dRes.vectors[0]) {
      const sim = Math.max(0, Math.min(1, cosine(qRes.vectors[0], dRes.vectors[0])));
      dropRate = Math.max(0, 1 - sim);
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
    coverage,
  };
}
