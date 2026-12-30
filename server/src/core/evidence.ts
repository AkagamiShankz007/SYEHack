/**
 * Quoted-sentence evidence rule (F3 / F13 / Semantic P1).
 * Every 'ink' mark must carry an exact verbatim sentence from the source book text.
 * Evidence selection uses embedding cosine similarity (never lexical overlap).
 */

import type { MarkResult } from '../../../packages/contracts/index.ts';
import { cosine } from '../sarvam/embeddings.ts';
import { SEMANTIC_CONFIG } from './semanticConfig.ts';
import { classifyProbability } from './thresholds.ts';

const MIN_QUOTE_CHARS = 3;

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/** Split source text into trimmed sentences while keeping verbatim punctuation (supports Hindi danda । / ॥). */
export function splitIntoSentences(sourceText: string): string[] {
  const cleaned = sourceText.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n।॥]+(?:[.!?।॥]+|$)/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

/** Verify that a quote is non-trivial, contains alphanumeric/Indic content, and appears verbatim in sourceText. */
export function isExactQuoteInSource(sourceText: string, quote: string | undefined): boolean {
  if (!quote) return false;
  const trimmedQuote = normalizeWhitespace(quote);
  if (trimmedQuote.length < MIN_QUOTE_CHARS) return false;
  // Reject punctuation-only or whitespace-only quotes.
  if (!/[\p{L}\p{N}]/u.test(trimmedQuote)) return false;
  const trimmedSource = normalizeWhitespace(sourceText);
  return trimmedSource.includes(trimmedQuote);
}

/**
 * Enforce evidence discipline on any MarkResult (F3).
 * Downgrades 'ink' -> 'amber' if the quote is missing, trivial, or not verbatim in sourceText.
 */
export function assertMarkEvidenceDiscipline(sourceText: string, result: MarkResult): MarkResult {
  const grounded = isExactQuoteInSource(sourceText, result.evidence);
  const { prob, label, state } = classifyProbability(result.prob, grounded);

  return {
    ...result,
    prob,
    label,
    state,
    ...(grounded ? { evidence: result.evidence } : { evidence: undefined }),
  };
}

/**
 * Select the single best-matching verbatim sentence from sourceText using embedding cosine similarity.
 * Returns undefined if no sentence clears minSim or fails the exact-quote check.
 */
export function selectEvidenceSentence(
  sourceText: string,
  answerVector: ArrayLike<number>,
  sentenceVectors: Array<ArrayLike<number>>,
  minSim = SEMANTIC_CONFIG.evidenceMinSim,
): { evidence: string | undefined; sim: number } {
  const sentences = splitIntoSentences(sourceText);
  if (sentences.length === 0 || sentenceVectors.length === 0 || answerVector.length === 0) {
    return { evidence: undefined, sim: 0 };
  }

  let bestSentence: string | undefined;
  let bestSim = -1;
  const count = Math.min(sentences.length, sentenceVectors.length);
  for (let i = 0; i < count; i += 1) {
    const vec = sentenceVectors[i];
    if (!vec || vec.length === 0) continue;
    const sim = cosine(answerVector, vec);
    if (sim > bestSim) {
      bestSim = sim;
      bestSentence = sentences[i];
    }
  }

  if (!bestSentence || bestSim < minSim) {
    return { evidence: undefined, sim: Math.max(0, bestSim) };
  }

  const grounded = isExactQuoteInSource(sourceText, bestSentence);
  return {
    evidence: grounded ? bestSentence : undefined,
    sim: bestSim,
  };
}
