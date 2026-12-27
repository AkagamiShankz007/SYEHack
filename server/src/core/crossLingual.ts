import { translateText } from '../sarvam/translate.ts';

export interface CrossLingualPreparation {
  originalSpoken: string;
  spokenLang: string;
  passageLang: string;
  normalizedForMarking: string;
  mode: 'mayura-translated' | 'passthrough-same-lang' | 'passthrough-no-key';
  warning?: string;
}

/**
 * F27 — Cross-lingual recall helper (e.g., read EN -> speak HI/KN/TA).
 * Translates spoken recall into the passage language via Mayura when SARVAM_API_KEY is set,
 * or passes through honestly with a warning when running offline/without key.
 */
export async function prepareCrossLingualAnswer(input: {
  spokenText: string;
  spokenLang: string;
  passageLang: string;
}): Promise<CrossLingualPreparation> {
  const spoken = input.spokenText.trim();
  const sLang = input.spokenLang.toLowerCase();
  const pLang = input.passageLang.toLowerCase();

  if (sLang === pLang) {
    return {
      originalSpoken: spoken,
      spokenLang: sLang,
      passageLang: pLang,
      normalizedForMarking: spoken,
      mode: 'passthrough-same-lang',
    };
  }

  if (!process.env.SARVAM_API_KEY) {
    return {
      originalSpoken: spoken,
      spokenLang: sLang,
      passageLang: pLang,
      normalizedForMarking: spoken,
      mode: 'passthrough-no-key',
      warning: 'SARVAM_API_KEY not configured; cross-lingual translation skipped.',
    };
  }

  const translated = await translateText(spoken, pLang, { sourceLang: sLang });
  return {
    originalSpoken: spoken,
    spokenLang: sLang,
    passageLang: pLang,
    normalizedForMarking: translated,
    mode: 'mayura-translated',
  };
}
