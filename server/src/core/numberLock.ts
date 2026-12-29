import type { LineState, MarkResult } from '../../../packages/contracts/index.ts';

/**
 * Number & quote-lock marking (F28 / v3 §5.3).
 * Hard rule: any wrong number or fabricated quoted phrase scoped to the reader's span
 * overrides the model and never returns 'ink'.
 */

export interface LockDetail {
  kind: 'number' | 'quote';
  said: string;
  text: string;
}

export interface DriftCheckResult {
  hasDrift: boolean;
  digitDrift: boolean;
  quoteDrift: boolean;
  sourceNumbers: string[];
  answerNumbers: string[];
  missingQuotes: string[];
  lock?: LockDetail;
}

const INDIC_DIGIT_BASES = [
  0x0966, // Devanagari ०-९
  0x0ce6, // Kannada ೦-೯
  0x0be6, // Tamil ௦-௯
  0x0c66, // Telugu ౦-౯
  0x09e6, // Bengali ০-৯
  0x0d66, // Malayalam ೦-೯
  0x0ae6, // Gujarati ૦-૯
  0x0b66, // Odia ୦-୯
  0x0a66, // Gurmukhi ੦-੯
];

const NUMBER_WORDS_ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};

const NUMBER_WORDS_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function normalizeIndicDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    let mapped = ch;
    for (const base of INDIC_DIGIT_BASES) {
      if (cp >= base && cp <= base + 9) {
        mapped = String(cp - base);
        break;
      }
    }
    out += mapped;
  }
  return out;
}

function normalizeToken(value: string): string {
  return normalizeIndicDigits(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Extract normalized numeric strings from digits, Indic digits, and simple English number words. */
export function extractNumbers(text: string): string[] {
  const ascii = normalizeIndicDigits(text);
  const rawDigits = ascii.match(/\b\d+(?:[.,]\d+)?%?/g) ?? [];
  const results = rawDigits.map((n) => n.replace(/,/g, ''));

  const words = ascii.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (w.includes('-')) {
      const [a, b] = w.split('-');
      if (a in NUMBER_WORDS_TENS && b in NUMBER_WORDS_ONES) {
        results.push(String(NUMBER_WORDS_TENS[a] + NUMBER_WORDS_ONES[b]));
        continue;
      }
    }
    if (w in NUMBER_WORDS_TENS) {
      const next = words[i + 1];
      if (next && next in NUMBER_WORDS_ONES && NUMBER_WORDS_ONES[next] < 10) {
        results.push(String(NUMBER_WORDS_TENS[w] + NUMBER_WORDS_ONES[next]));
        i += 1;
      } else {
        results.push(String(NUMBER_WORDS_TENS[w]));
      }
    } else if (w in NUMBER_WORDS_ONES) {
      // Avoid counting standalone "one" as a hard mismatch unless digits are present in source
      results.push(String(NUMBER_WORDS_ONES[w]));
    }
  }

  return results;
}

/** Extract double-quoted phrases ("..." or “...”). */
export function extractQuotedPhrases(text: string): string[] {
  const matches = text.match(/[“"]([^”"]{2,})[”"]/g) ?? [];
  return matches.map((m) => m.slice(1, -1).trim()).filter(Boolean);
}

/**
 * Detect digit or verbatim quote drift between source text and reader answer/span.
 * Also detects extra/wrong numbers in the reader's span when the line contains numbers.
 */
export function detectNumberOrQuoteDrift(
  sourceText: string,
  answer: string,
  otherSectionNumbers?: Set<string>,
): DriftCheckResult {
  const sourceNumbers = extractNumbers(sourceText);
  const answerNumbers = extractNumbers(answer);
  const sourceNumberSet = new Set(sourceNumbers.map((n) => n.replace(/,/g, '')));
  const answerNumberSet = new Set(answerNumbers.map((n) => n.replace(/,/g, '')));

  let lock: LockDetail | undefined;

  // 1) Wrong number introduced in reader's span for a line that has numbers.
  //    Ignore numbers that legitimately belong to other lines in the same section.
  const extraAnswerNumber = sourceNumbers.length > 0
    ? answerNumbers.find((num) => {
        const clean = num.replace(/,/g, '');
        return !sourceNumberSet.has(clean) && !(otherSectionNumbers?.has(clean) ?? false);
      })
    : undefined;

  // 2) Missing number from source line
  const missingSourceNumber = sourceNumbers.find((num) => !answerNumberSet.has(num.replace(/,/g, '')));

  const digitDrift = Boolean(extraAnswerNumber) || Boolean(missingSourceNumber);
  if (extraAnswerNumber && missingSourceNumber) {
    lock = { kind: 'number', said: extraAnswerNumber, text: missingSourceNumber };
  } else if (extraAnswerNumber) {
    lock = { kind: 'number', said: extraAnswerNumber, text: sourceNumbers[0] ?? '' };
  } else if (missingSourceNumber && answerNumbers.length > 0) {
    // Only report a lock when the reader gave a non-section number (avoid blaming line 2's number on line 1)
    const foreignNum = answerNumbers.find((num) => {
      const clean = num.replace(/,/g, '');
      return !sourceNumberSet.has(clean) && !(otherSectionNumbers?.has(clean) ?? false);
    });
    if (foreignNum) {
      lock = { kind: 'number', said: foreignNum, text: missingSourceNumber };
    }
  }

  const sourceQuotes = extractQuotedPhrases(sourceText);
  const normalizedAnswer = normalizeToken(answer);
  const missingQuotes = sourceQuotes.filter(
    (quote) => !normalizedAnswer.includes(normalizeToken(quote)),
  );

  // Also check if reader fabricated a quoted phrase (>= 4 words) not in the source text
  const normalizedSource = normalizeToken(sourceText);
  const answerQuotes = extractQuotedPhrases(answer);
  const fabricatedQuote = answerQuotes.find((q) => {
    const wordCount = q.split(/\s+/).filter(Boolean).length;
    return wordCount >= 4 && !normalizedSource.includes(normalizeToken(q));
  });

  const quoteDrift = missingQuotes.length > 0 || Boolean(fabricatedQuote);
  if (!lock && fabricatedQuote) {
    lock = { kind: 'quote', said: fabricatedQuote, text: sourceText };
  }

  return {
    hasDrift: digitDrift || quoteDrift,
    digitDrift,
    quoteDrift,
    sourceNumbers,
    answerNumbers,
    missingQuotes,
    lock,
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
  otherSectionNumbers?: Set<string>,
): { result: MarkResult; drift: DriftCheckResult } {
  const drift = detectNumberOrQuoteDrift(sourceText, answer, otherSectionNumbers);
  if (!drift.hasDrift || result.label !== 'ink') {
    return { result, drift };
  }

  return {
    drift,
    result: {
      ...result,
      prob: Math.min(result.prob, 0.49),
      label: 'amber',
      state: 'amber' as LineState,
      ...(drift.lock ? { lock: drift.lock } : {}),
    } as MarkResult,
  };
}
