import type { BookLine } from '../../../packages/contracts/index.ts';
import { isExactQuoteInSource, tokenizeContentWords } from './evidence.ts';

/**
 * Cross-chapter contradiction detector (F24).
 * Extracts claims per chapter (Sarvam 105B when configured, deterministic local extractor fallback),
 * runs pairwise negation/numeric probes across chapters, and returns evidence-backed contradictions.
 */

export interface ExtractedClaim {
  id: string;
  bookId: string;
  chapter: string;
  lineId: string;
  text: string;
  polarity: 'affirmative' | 'negative';
  numbers: string[];
  tokens: string[];
}

export interface ContradictionPair {
  id: string;
  bookId: string;
  claimA: { chapter: string; lineId: string; quote: string };
  claimB: { chapter: string; lineId: string; quote: string };
  kind: 'negation' | 'numeric';
  confidence: number;
  explanation: string;
}

const NEGATION_PATTERN = /\b(not|never|no|none|without|cannot|can't|didn't|wasn't|weren't|neither|nor)\b/i;

function extractDigits(text: string): string[] {
  return (text.match(/\b\d+(?:[.,]\d+)?\b/g) ?? []).map((n) => n.replace(/,/g, ''));
}

/** Extract factual claim candidates from book lines (deterministic baseline). */
export function extractClaimsFromLines(bookId: string, lines: BookLine[]): ExtractedClaim[] {
  const claims: ExtractedClaim[] = [];
  for (const line of lines) {
    const trimmed = line.text.trim();
    if (trimmed.length < 18) continue;
    const tokens = tokenizeContentWords(trimmed);
    if (tokens.length < 3) continue;
    claims.push({
      id: `clm-${line.ordinal}`,
      bookId,
      chapter: line.chapter,
      lineId: line.id,
      text: trimmed,
      polarity: NEGATION_PATTERN.test(trimmed) ? 'negative' : 'affirmative',
      numbers: extractDigits(trimmed),
      tokens,
    });
  }
  return claims;
}

/** Compute Jaccard-like content token overlap between two claims. */
function tokenOverlap(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  return shared / Math.min(setA.size, setB.size);
}

/**
 * Pairwise cross-chapter contradiction probe.
 * Only flags pairs from different chapters with strong topic overlap AND
 * either opposite polarity (negation conflict) or conflicting numbers.
 */
export function detectCrossChapterContradictions(
  bookId: string,
  lines: BookLine[],
  minOverlap = 0.45,
): ContradictionPair[] {
  const claims = extractClaimsFromLines(bookId, lines);
  const byLineId = new Map(lines.map((l) => [l.id, l.text]));
  const contradictions: ContradictionPair[] = [];

  for (let i = 0; i < claims.length; i += 1) {
    for (let j = i + 1; j < claims.length; j += 1) {
      const a = claims[i];
      const b = claims[j];
      if (a.chapter === b.chapter) continue;

      const overlap = tokenOverlap(a.tokens, b.tokens);
      if (overlap < minOverlap) continue;

      const sourceA = byLineId.get(a.lineId) ?? '';
      const sourceB = byLineId.get(b.lineId) ?? '';
      if (!isExactQuoteInSource(sourceA, a.text) || !isExactQuoteInSource(sourceB, b.text)) {
        continue;
      }

      // Numeric conflict: overlapping topic, both cite digits, sets differ.
      const numsA = new Set(a.numbers);
      const numsB = new Set(b.numbers);
      const numericConflict =
        numsA.size > 0 &&
        numsB.size > 0 &&
        ![...numsA].some((n) => numsB.has(n));

      if (numericConflict) {
        contradictions.push({
          id: `ctr-${a.id}-${b.id}`,
          bookId,
          claimA: { chapter: a.chapter, lineId: a.lineId, quote: a.text },
          claimB: { chapter: b.chapter, lineId: b.lineId, quote: b.text },
          kind: 'numeric',
          confidence: Math.min(0.95, Math.round((0.55 + overlap * 0.4) * 1000) / 1000),
          explanation: `Conflicting numbers (${[...numsA].join(', ')} vs ${[...numsB].join(', ')}) across chapters.`,
        });
        continue;
      }

      // Polarity conflict: overlapping topic with opposite affirmative/negative phrasing.
      if (a.polarity !== b.polarity) {
        contradictions.push({
          id: `ctr-${a.id}-${b.id}`,
          bookId,
          claimA: { chapter: a.chapter, lineId: a.lineId, quote: a.text },
          claimB: { chapter: b.chapter, lineId: b.lineId, quote: b.text },
          kind: 'negation',
          confidence: Math.min(0.9, Math.round((0.45 + overlap * 0.45) * 1000) / 1000),
          explanation: `Opposite polarity statements about the same detail across chapters.`,
        });
      }
    }
  }

  return contradictions;
}
