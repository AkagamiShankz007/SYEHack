import type { BookLine } from '../../../packages/contracts/index.ts';
import { cosine } from '../sarvam/embeddings.ts';
import type { UnavailableReason } from '../sarvam/judge.ts';
import { isExactQuoteInSource } from './evidence.ts';
import { extractNumbers } from './numberLock.ts';
import { SEMANTIC_CONFIG } from './semanticConfig.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * Semantic cross-chapter contradiction detector (F24 / Semantic P5).
 * Stage 1: retrieve candidate pairs from different chapters via embedding cosine similarity.
 * Stage 2: judge candidate pairs with Sarvam 105B (up to 10 pairs per call, capped at 200 pairs).
 * Never uses negation regexes or word-overlap formulas.
 */

export interface ContradictionPair {
  id: string;
  bookId: string;
  claimA: { chapter: string; lineId: string; quote: string };
  claimB: { chapter: string; lineId: string; quote: string };
  kind: 'negation' | 'numeric' | 'factual';
  confidence: number;
  explanation: string;
}

export interface ContradictionResult {
  status: 'ok' | 'judge_unavailable';
  reason?: UnavailableReason;
  contradictions: ContradictionPair[];
  truncated?: boolean;
}

const MAX_CANDIDATE_PAIRS = 200;
const MAX_PAIRS_PER_JUDGE_CALL = 10;

export async function detectCrossChapterContradictions(
  bookId: string,
  lines: BookLine[],
  candidateMinSim = SEMANTIC_CONFIG.contradictionCandidateMinSim,
): Promise<ContradictionResult> {
  if (lines.length < 2) {
    return { status: 'ok', contradictions: [] };
  }

  const provider = getSemanticProvider();
  const embedRes = await provider.embed(lines.map((l) => l.text), 'document');
  if (!embedRes.ok) {
    return { status: 'judge_unavailable', reason: embedRes.reason, contradictions: [] };
  }

  // Stage 1: retrieve top cross-chapter candidate pairs by cosine similarity.
  const candidates: Array<{ a: BookLine; b: BookLine; sim: number }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const a = lines[i];
    const vecA = embedRes.vectors[i] ?? [];
    for (let j = i + 1; j < lines.length; j += 1) {
      const b = lines[j];
      if (a.chapter === b.chapter) continue;
      const vecB = embedRes.vectors[j] ?? [];
      const sim = cosine(vecA, vecB);
      if (sim >= candidateMinSim) {
        candidates.push({ a, b, sim });
      }
    }
  }

  candidates.sort((x, y) => y.sim - x.sim);
  const truncated = candidates.length > MAX_CANDIDATE_PAIRS;
  const capped = candidates.slice(0, MAX_CANDIDATE_PAIRS);
  if (capped.length === 0) {
    return { status: 'ok', contradictions: [], truncated: false };
  }

  // Stage 2: judge candidate pairs in batches of <= 10.
  const contradictions: ContradictionPair[] = [];
  for (let start = 0; start < capped.length; start += MAX_PAIRS_PER_JUDGE_CALL) {
    const batch = capped.slice(start, start + MAX_PAIRS_PER_JUDGE_CALL);
    const judgeRes = await provider.judge<
      Array<{
        pairIndex: number;
        contradicts: boolean;
        kind: 'negation' | 'numeric' | 'factual';
        confidence: number;
        explanation: string;
        quoteA: string;
        quoteB: string;
      }>
    >('contradictions', {
      system:
        'For each pair of sentences from different chapters, decide if they actually contradict each other. ' +
        'Paraphrases with the same meaning (e.g. "never married" vs "unmarried", "not unhappy" vs "happy") are NOT contradictions. ' +
        'Return JSON: { "results": [ { "pairIndex": 0, "contradicts": true|false, "kind": "negation"|"numeric"|"factual", "confidence": 0.0-1.0, "explanation": "...", "quoteA": "exact substring of a", "quoteB": "exact substring of b" } ] }.',
      user: JSON.stringify(batch.map((c, idx) => ({ pairIndex: idx, a: c.a.text, b: c.b.text }))),
      validate: (parsed) => {
        if (!parsed || typeof parsed !== 'object') return null;
        const arr = (parsed as { results?: unknown }).results;
        if (!Array.isArray(arr)) return null;
        const out = [];
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          if (typeof obj.pairIndex !== 'number' || typeof obj.contradicts !== 'boolean') continue;
          const kind = obj.kind === 'negation' || obj.kind === 'numeric' || obj.kind === 'factual' ? obj.kind : 'factual';
          const conf = typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
            ? Math.min(1, Math.max(0, Math.round(obj.confidence * 1000) / 1000))
            : 0.7;
          out.push({
            pairIndex: obj.pairIndex,
            contradicts: obj.contradicts,
            kind: kind as 'negation' | 'numeric' | 'factual',
            confidence: conf,
            explanation: typeof obj.explanation === 'string' ? obj.explanation.trim() : '',
            quoteA: typeof obj.quoteA === 'string' ? obj.quoteA : '',
            quoteB: typeof obj.quoteB === 'string' ? obj.quoteB : '',
          });
        }
        return out;
      },
    });

    if (!judgeRes.ok) {
      return { status: 'judge_unavailable', reason: judgeRes.reason, contradictions: [] };
    }

    for (const r of judgeRes.value) {
      if (!r.contradicts) continue;
      const cand = batch[r.pairIndex];
      if (!cand) continue;
      const qA = isExactQuoteInSource(cand.a.text, r.quoteA) ? r.quoteA : cand.a.text;
      const qB = isExactQuoteInSource(cand.b.text, r.quoteB) ? r.quoteB : cand.b.text;

      // Guard: kind 'numeric' accepted only if normalized digits actually differ.
      let kind = r.kind;
      if (kind === 'numeric') {
        const numsA = new Set(extractNumbers(cand.a.text));
        const numsB = new Set(extractNumbers(cand.b.text));
        const differs = numsA.size > 0 && numsB.size > 0 && ![...numsA].some((n) => numsB.has(n));
        if (!differs) kind = 'factual';
      }

      contradictions.push({
        id: `ctr-${cand.a.ordinal}-${cand.b.ordinal}`,
        bookId,
        claimA: { chapter: cand.a.chapter, lineId: cand.a.id, quote: qA },
        claimB: { chapter: cand.b.chapter, lineId: cand.b.id, quote: qB },
        kind,
        confidence: r.confidence,
        explanation: r.explanation || 'Conflicting claims across chapters.',
      });
    }
  }

  return { status: 'ok', contradictions, truncated };
}
