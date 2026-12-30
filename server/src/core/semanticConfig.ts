/**
 * Frozen semantic similarity thresholds for Sarvam `embeddinggemma-2` (768-d unit vectors).
 * Provisional operating points pending live calibration via `scripts/calibrate-semantic.ts`
 * on `packages/fixtures/semantic-golden.ts`. Update in one commit with measurement attached.
 */
export const SEMANTIC_CONFIG = Object.freeze({
  /** Minimum cosine(query(answer), doc(sentence)) to accept a verbatim sentence as evidence. */
  evidenceMinSim: 0.45,
  /** Piecewise-linear cosine -> passB probability anchors (provisional for embeddinggemma-2). */
  simToProb: Object.freeze({
    zero: 0.35,   // cos <= 0.35 -> prob 0.0
    amber: 0.55,  // cos == 0.55 -> prob 0.75 (PRISM_THRESHOLDS.amber)
    ink: 0.68,    // cos == 0.68 -> prob 0.85 (PRISM_THRESHOLDS.ink)
    one: 0.88,    // cos >= 0.88 -> prob 1.0
  }),
  /** Cross-chapter / cross-book contradiction retrieval floor (doc-to-doc cosine). */
  contradictionCandidateMinSim: 0.55,
  /** Argument tree node recall floor (query(answer)-to-doc(node) cosine). */
  argNodeMinSim: 0.52,
  /** Camera live-capture per-line deduplication floor (doc-to-doc cosine). */
  cameraDedupeSim: 0.92,
  /** Minimum cosine gain required to suggest a mishearing correction chip. */
  mishearingMinGain: 0.04,
  /** Maximum texts per embedding batch request. */
  embedBatchSize: 64,
  /** In-memory LRU cache capacity (Float32Array vectors). */
  embedCacheMaxEntries: 4000,
});

/**
 * Map a cosine similarity into a calibrated [0, 1] probability using the frozen
 * piecewise-linear anchors in SEMANTIC_CONFIG.simToProb.
 */
export function simToProbability(sim: number): number {
  if (!Number.isFinite(sim)) return 0;
  const { zero, amber, ink, one } = SEMANTIC_CONFIG.simToProb;
  if (sim <= zero) return 0;
  if (sim >= one) return 1;
  let prob: number;
  if (sim <= amber) {
    prob = ((sim - zero) / (amber - zero)) * 0.75;
  } else if (sim <= ink) {
    prob = 0.75 + ((sim - amber) / (ink - amber)) * 0.1;
  } else {
    prob = 0.85 + ((sim - ink) / (one - ink)) * 0.15;
  }
  return Math.round(Math.min(1, Math.max(0, prob)) * 1000) / 1000;
}
