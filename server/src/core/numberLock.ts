import type { LineState, MarkResult } from '../../../packages/contracts/index.ts';

/**
 * Number & quote-lock marking (F28).
 * Hard rule: any digit drift or quoted-phrase drift forces 'amber', never 'ink'.
 */

export interface DriftCheckResult {
  hasDrift: boolean;
  digitDrift: boolean;
  quoteDrift: boolean;
  sourceNumbers: string[];
  answerNumbers: string[];
  missingQuotes: string[];
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Extract numeric tokens (integers, decimals, percentages, years). */
export function extractNumbers(text: string): string[] {
  return text.match(/\b\d+(?:[.,]\d+)?%?/g) ?? [];
}

/** Extract double-quoted phrases ("..." or “...”). */
export function extractQuotedPhrases(text: string): string[] {
  const matches = text.match(/[“"]([^”"]{2,})[”"]/g) ?? [];
  return matches.map((m) => m.slice(1, -1).trim()).filter(Boolean);
}

/** Detect digit or verbatim quote drift between source text and reader answer. */
export function detectNumberOrQuoteDrift(sourceText: string, answer: string): DriftCheckResult {
  const sourceNumbers = extractNumbers(sourceText);
  const answerNumbers = extractNumbers(answer);
  const answerNumberSet = new Set(answerNumbers.map((n) => n.replace(/,/g, '')));

  const digitDrift = sourceNumbers.some(
    (num) => !answerNumberSet.has(num.replace(/,/g, '')),
  );

  const sourceQuotes = extractQuotedPhrases(sourceText);
  const normalizedAnswer = normalizeToken(answer);
  const missingQuotes = sourceQuotes.filter(
    (quote) => !normalizedAnswer.includes(normalizeToken(quote)),
  );
  const quoteDrift = missingQuotes.length > 0;

  return {
    hasDrift: digitDrift || quoteDrift,
    digitDrift,
    quoteDrift,
    sourceNumbers,
    answerNumbers,
    missingQuotes,
  };
}

/**
 * Apply number/quote-lock guard to a MarkResult.
 * If digit or quote drift exists, 'ink' is downgraded to 'amber' (never 'ink').
 */
export function applyNumberQuoteLock(
  sourceText: string,
  answer: string,
  result: MarkResult,
): { result: MarkResult; drift: DriftCheckResult } {
  const drift = detectNumberOrQuoteDrift(sourceText, answer);
  if (!drift.hasDrift || result.label !== 'ink') {
    return { result, drift };
  }

  return {
    drift,
    result: {
      ...result,
      label: 'amber',
      state: 'amber' as LineState,
    },
  };
}
