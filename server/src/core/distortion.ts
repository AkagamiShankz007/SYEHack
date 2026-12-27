import { tokenizeContentWords } from './evidence.ts';
import { detectNumberOrQuoteDrift } from './numberLock.ts';

/**
 * Distortion taxonomy classifier (F19 — 6 classes).
 * Classifies how a reader's spoken recall diverged from the book line.
 */

export type DistortionClass =
  | 'accurate'
  | 'omission'
  | 'digit_drift'
  | 'polarity_flip'
  | 'substitution'
  | 'fabrication';

export interface DistortionClassification {
  category: DistortionClass;
  confidence: number;
  explanation: string;
  youSaid: string;
  bookSays: string;
  audioSliceUrl?: string;
}

const NEGATION_RE = /\b(not|never|no|none|without|cannot|can't|didn't|wasn't|weren't)\b/i;

export function classifyDistortion(
  bookSays: string,
  youSaid: string,
  audioSliceUrl?: string,
): DistortionClassification {
  const srcTokens = tokenizeContentWords(bookSays);
  const ansTokens = tokenizeContentWords(youSaid);
  const srcSet = new Set(srcTokens);
  const ansSet = new Set(ansTokens);

  if (ansTokens.length === 0) {
    return {
      category: 'omission',
      confidence: 0.95,
      explanation: 'No content words recalled from the line.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  let overlap = 0;
  for (const t of srcSet) {
    if (ansSet.has(t)) overlap += 1;
  }
  const recall = srcSet.size === 0 ? 0 : overlap / srcSet.size;
  const drift = detectNumberOrQuoteDrift(bookSays, youSaid);

  if (drift.digitDrift || drift.quoteDrift) {
    return {
      category: 'digit_drift',
      confidence: 0.9,
      explanation: drift.digitDrift
        ? 'Numeric detail shifted from the source line.'
        : 'Verbatim quoted phrase altered or dropped.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  if (NEGATION_RE.test(bookSays) !== NEGATION_RE.test(youSaid) && recall >= 0.35) {
    return {
      category: 'polarity_flip',
      confidence: 0.86,
      explanation: 'Negation or affirmation flipped compared to the book.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  if (recall >= 0.85) {
    return {
      category: 'accurate',
      confidence: 0.92,
      explanation: 'High alignment with key content words in the book.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  if (recall >= 0.45 && ansTokens.length < srcTokens.length) {
    return {
      category: 'omission',
      confidence: 0.78,
      explanation: 'Core idea present, but one or more key details were left out.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  if (recall >= 0.25) {
    return {
      category: 'substitution',
      confidence: 0.74,
      explanation: 'Partial overlap with substituted phrasing or entities.',
      youSaid,
      bookSays,
      ...(audioSliceUrl ? { audioSliceUrl } : {}),
    };
  }

  return {
    category: 'fabrication',
    confidence: 0.88,
    explanation: 'Minimal grounding in the source line; statement appears invented or unrelated.',
    youSaid,
    bookSays,
    ...(audioSliceUrl ? { audioSliceUrl } : {}),
  };
}
