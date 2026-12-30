/**
 * Quoted-sentence evidence rule (F3 / F13).
 * Every 'ink' mark must carry an exact verbatim sentence from the source book text.
 * Never paraphrase, invent, or return a substring that is not present in the source.
 */

import type { MarkResult } from '../../../packages/contracts/index.ts';
import { classifyProbability } from './thresholds.ts';

const MIN_QUOTE_CHARS = 3;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'into', 'is', 'it', 'its', 'of', 'on', 'or', 'she', 'that', 'the', 'their',
  'there', 'this', 'to', 'was', 'were', 'who', 'with',
]);

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

export function tokenizeContentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

/** Split source text into trimmed sentences while keeping verbatim punctuation. */
export function splitIntoSentences(sourceText: string): string[] {
  const cleaned = sourceText.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+(?:[.!?]+|$)/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

/** Verify that a quote is non-trivial, contains alphanumeric content, and appears verbatim in sourceText. */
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
 * Extract the single best-matching verbatim sentence from sourceText for a reader's answer.
 * Returns undefined if there is no meaningful content-word overlap.
 */
export function extractEvidenceSentence(
  sourceText: string,
  answer: string,
  minOverlapRatio = 0.25,
): string | undefined {
  const sentences = splitIntoSentences(sourceText);
  if (sentences.length === 0) return undefined;

  const answerTokens = new Set(tokenizeContentWords(answer));
  if (answerTokens.size === 0) return undefined;

  let bestSentence: string | undefined;
  let bestScore = 0;

  for (const sentence of sentences) {
    const sentenceTokens = tokenizeContentWords(sentence);
    if (sentenceTokens.length === 0) continue;

    let hits = 0;
    for (const token of sentenceTokens) {
      if (answerTokens.has(token)) hits += 1;
    }

    const overlap = hits / sentenceTokens.length;
    if (hits > 0 && overlap > bestScore) {
      bestScore = overlap;
      bestSentence = sentence;
    }
  }

  if (!bestSentence || bestScore < minOverlapRatio) {
    return undefined;
  }

  return isExactQuoteInSource(sourceText, bestSentence) ? bestSentence : undefined;
}
