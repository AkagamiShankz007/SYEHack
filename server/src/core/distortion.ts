import type { UnavailableReason } from '../sarvam/judge.ts';
import { detectNumberOrQuoteDrift } from './numberLock.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * Semantic distortion taxonomy classifier (F19, 6 classes / Semantic P4).
 * Uses Sarvam 105B with verbatim quote guards and digit-drift verification.
 * Returns unavailable status when the judge cannot answer.
 */

export type DistortionClass =
  | 'accurate'
  | 'omission'
  | 'digit_drift'
  | 'polarity_flip'
  | 'substitution'
  | 'fabrication';

export interface DistortionClassification {
  status: 'ok';
  category: DistortionClass;
  confidence: number;
  explanation: string;
  quoteFromBook?: string;
  quoteFromYou?: string;
  youSaid: string;
  bookSays: string;
  audioSliceUrl?: string;
}

export interface DistortionUnavailable {
  status: 'unavailable';
  reason: UnavailableReason;
}

const VALID_CLASSES = new Set<DistortionClass>([
  'accurate',
  'omission',
  'digit_drift',
  'polarity_flip',
  'substitution',
  'fabrication',
]);

export async function classifyDistortion(
  bookSays: string,
  youSaid: string,
  audioSliceUrl?: string,
): Promise<DistortionClassification | DistortionUnavailable> {
  const provider = getSemanticProvider();
  const judgeRes = await provider.judge<{
    category: DistortionClass;
    confidence: number;
    explanation: string;
    quoteFromBook?: string;
    quoteFromYou?: string;
  }>('distortion', {
    system:
      'Classify how the reader recall diverged from the book sentence into EXACTLY ONE category: ' +
      '"accurate", "omission", "digit_drift", "polarity_flip", "substitution", or "fabrication". ' +
      'Paraphrases with the same meaning (e.g. "never married" vs "was unmarried", "went into" vs "went to" or "entered") are "accurate". ' +
      'If the reader reverses negation or affirmation (e.g. book says "A lion went into the forest" and reader says "The lion never entered the woods"), ALWAYS choose "polarity_flip", NOT "substitution". ' +
      'Return JSON: { "category": "...", "confidence": 0.0-1.0, "explanation": "short sentence", "quoteFromBook": "exact substring", "quoteFromYou": "exact substring" }.',
    user: JSON.stringify({ bookSays, youSaid }),
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object') return null;
      const obj = parsed as Record<string, unknown>;
      if (typeof obj.category !== 'string' || !VALID_CLASSES.has(obj.category as DistortionClass)) return null;
      const conf = typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
        ? Math.min(1, Math.max(0, Math.round(obj.confidence * 1000) / 1000))
        : 0.7;
      const explanation = typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
        ? obj.explanation.trim()
        : '';
      if (!explanation) return null;
      const qBook = typeof obj.quoteFromBook === 'string' && bookSays.includes(obj.quoteFromBook)
        ? obj.quoteFromBook
        : undefined;
      const qYou = typeof obj.quoteFromYou === 'string' && youSaid.includes(obj.quoteFromYou)
        ? obj.quoteFromYou
        : undefined;
      return {
        category: obj.category as DistortionClass,
        confidence: conf,
        explanation,
        quoteFromBook: qBook,
        quoteFromYou: qYou,
      };
    },
  });

  if (!judgeRes.ok) {
    return { status: 'unavailable', reason: judgeRes.reason };
  }

  let { category, confidence, explanation, quoteFromBook, quoteFromYou } = judgeRes.value;
  // Guard: digit_drift only allowed if normalized quantities actually differ.
  if (category === 'digit_drift') {
    const drift = detectNumberOrQuoteDrift(bookSays, youSaid);
    if (!drift.digitDrift && !drift.quoteDrift) {
      category = 'substitution';
    }
  }

  return {
    status: 'ok',
    category,
    confidence,
    explanation,
    ...(quoteFromBook ? { quoteFromBook } : {}),
    ...(quoteFromYou ? { quoteFromYou } : {}),
    youSaid,
    bookSays,
    ...(audioSliceUrl ? { audioSliceUrl } : {}),
  };
}
