import { createHash } from 'node:crypto';
import type { LineState, MarkResult } from '../../../packages/contracts/index.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * Number & quote-lock marking (F28 / Semantic P1).
 * Hard rule: any wrong number or fabricated quoted phrase attributed to the line
 * overrides the model and never returns 'ink'.
 * Digits (including Indic scripts) are normalized deterministically.
 * Number words / ordinals / spoken years in any language go through Sarvam 105B.
 */

export interface LockDetail {
  kind: 'number' | 'quote';
  said: string;
  text: string;
}

export interface NormalizedQuantity {
  surface: string;
  value: string;
}

export interface NormalizedQuantitiesResult {
  numbers: string[];
  mentions: NormalizedQuantity[];
  coverage: 'full' | 'digits-only';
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

export function normalizeIndicDigits(text: string): string {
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

/** Deterministic digit-only extraction (ASCII + Indic digits). Never uses word lists. */
export function extractNumbers(text: string): string[] {
  const ascii = normalizeIndicDigits(text);
  const rawDigits = ascii.match(/\b\d+(?:[.,]\d+)?%?/g) ?? [];
  return rawDigits.map((n) => n.replace(/,/g, ''));
}

const quantityCache = new Map<string, NormalizedQuantitiesResult>();

/**
 * Extract normalized quantities from text in any language.
 * Digits are deterministic; number words, ordinals, and spoken years come from Sarvam 105B
 * (validated so every returned surface is a substring of input).
 * Falls back honestly to digits-only if the judge is unavailable.
 */
export async function normalizeQuantities(
  text: string,
  options: { visitorId?: string } = {},
): Promise<NormalizedQuantitiesResult> {
  const key = createHash('sha256').update(text).digest('hex');
  const cached = quantityCache.get(key);
  if (cached) return cached;

  const digits = extractNumbers(text);
  const digitMentions: NormalizedQuantity[] = digits.map((v) => ({ surface: v, value: v }));

  const provider = getSemanticProvider();
  const judgeRes = await provider.judge<NormalizedQuantity[]>('quantities', {
    system:
      'Extract all explicit numeric quantities, years, counts, and spoken numbers (in any language) from the text. ' +
      'Do NOT extract pronouns or idioms like "one of the", "someone", "once" when they are not counting a quantity. ' +
      'Return JSON: { "quantities": [ { "surface": "<exact substring from text>", "value": "<canonical ASCII digits>" } ] }.',
    user: text,
    visitorId: options.visitorId,
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object') return null;
      const arr = (parsed as { quantities?: unknown }).quantities;
      if (!Array.isArray(arr)) return null;
      const out: NormalizedQuantity[] = [];
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const surface = (item as { surface?: unknown }).surface;
        const value = (item as { value?: unknown }).value;
        if (typeof surface !== 'string' || typeof value !== 'string') continue;
        const cleanSurface = surface.trim();
        const cleanVal = normalizeIndicDigits(value).replace(/,/g, '').trim();
        if (!cleanSurface || !cleanVal) continue;
        // Guard: every returned surface must be an exact substring of the input (case-insensitive).
        if (!text.toLowerCase().includes(cleanSurface.toLowerCase())) continue;
        out.push({ surface: cleanSurface, value: cleanVal });
      }
      return out;
    },
  });

  if (!judgeRes.ok) {
    return { numbers: digits, mentions: digitMentions, coverage: 'digits-only' };
  }

  const seenValues = new Set<string>();
  const mentions: NormalizedQuantity[] = [];
  for (const m of [...judgeRes.value, ...digitMentions]) {
    if (!seenValues.has(m.value)) {
      seenValues.add(m.value);
      mentions.push(m);
    }
  }
  const result: NormalizedQuantitiesResult = {
    numbers: mentions.map((m) => m.value),
    mentions,
    coverage: 'full',
  };
  quantityCache.set(key, result);
  if (quantityCache.size > 2000) {
    const oldest = quantityCache.keys().next().value;
    if (oldest !== undefined) quantityCache.delete(oldest);
  }
  return result;
}

/** Extract double-quoted phrases ("..." or “...”). */
export function extractQuotedPhrases(text: string): string[] {
  const matches = text.match(/[“"]([^”"]{2,})[”"]/g) ?? [];
  return matches.map((m) => m.slice(1, -1).trim()).filter(Boolean);
}

/**
 * Detect digit or verbatim quote drift between source text and reader answer/attributed numbers.
 */
export function detectNumberOrQuoteDrift(
  sourceText: string,
  answer: string,
  options?: {
    sourceNumbersOverride?: string[];
    answerNumbersOverride?: string[];
    otherSectionNumbers?: Set<string>;
  },
): DriftCheckResult {
  const sourceNumbers = options?.sourceNumbersOverride ?? extractNumbers(sourceText);
  const answerNumbers = options?.answerNumbersOverride ?? extractNumbers(answer);
  const otherSectionNumbers = options?.otherSectionNumbers;
  const sourceNumberSet = new Set(sourceNumbers.map((n) => n.replace(/,/g, '')));
  const answerNumberSet = new Set(answerNumbers.map((n) => n.replace(/,/g, '')));

  let lock: LockDetail | undefined;

  const extraAnswerNumber = sourceNumbers.length > 0
    ? answerNumbers.find((num) => {
        const clean = num.replace(/,/g, '');
        return !sourceNumberSet.has(clean) && !(otherSectionNumbers?.has(clean) ?? false);
      })
    : undefined;

  const missingSourceNumber = sourceNumbers.find((num) => !answerNumberSet.has(num.replace(/,/g, '')));

  const digitDrift = Boolean(extraAnswerNumber) || Boolean(missingSourceNumber);
  if (extraAnswerNumber && missingSourceNumber) {
    lock = { kind: 'number', said: extraAnswerNumber, text: missingSourceNumber };
  } else if (extraAnswerNumber) {
    lock = { kind: 'number', said: extraAnswerNumber, text: sourceNumbers[0] ?? '' };
  } else if (missingSourceNumber && answerNumbers.length > 0) {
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
  options?: {
    sourceNumbersOverride?: string[];
    answerNumbersOverride?: string[];
    otherSectionNumbers?: Set<string>;
  },
): { result: MarkResult; drift: DriftCheckResult } {
  const drift = detectNumberOrQuoteDrift(sourceText, answer, options);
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
