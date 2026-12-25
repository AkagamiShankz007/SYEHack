import type { LineState, MarkResult } from '../../../packages/contracts/index.ts';

/**
 * Frozen Prism calibration thresholds (F2 / F13).
 * - amber:     0.750 — borderline recall or unverified evidence
 * - ink:       0.850 — recalled, ONLY if backed by exact quoted-sentence evidence
 * - quoteLock: 0.900 — strict threshold for high-confidence quote/number locks
 * - finish:    0.900 — completion confidence gate for finish()
 * - floor:     0.500 — minimum floor reported in calibration slices
 */
export const PRISM_THRESHOLDS = Object.freeze({
  floor: 0.5,
  amber: 0.75,
  ink: 0.85,
  quoteLock: 0.9,
  finish: 0.9,
});

export type MarkLabel = MarkResult['label'];

/** Clamp a raw probability into [0, 1] and round to 3 decimal places. */
export function normalizeProb(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.min(1, Math.max(0, raw));
  return Math.round(clamped * 1000) / 1000;
}

/**
 * Classify a calibrated probability using frozen Prism thresholds.
 * Hard rule: never return 'ink' without verified quoted-sentence evidence.
 */
export function classifyProbability(
  rawProb: number,
  hasEvidence: boolean,
): { prob: number; label: MarkLabel; state: LineState } {
  const prob = normalizeProb(rawProb);

  if (prob >= PRISM_THRESHOLDS.ink) {
    if (hasEvidence) {
      return { prob, label: 'ink', state: 'inked' };
    }
    return { prob, label: 'amber', state: 'amber' };
  }

  if (prob >= PRISM_THRESHOLDS.amber) {
    return { prob, label: 'amber', state: 'amber' };
  }

  return { prob, label: 'null', state: 'blank' };
}

/** Check whether a probability meets the frozen finish() threshold. */
export function meetsFinishThreshold(rawProb: number): boolean {
  return normalizeProb(rawProb) >= PRISM_THRESHOLDS.finish;
}
