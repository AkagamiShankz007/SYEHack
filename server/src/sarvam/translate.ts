import { SARVAM_API_BASE, getSarvamApiKey } from './client.ts';

const LANG_CODE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  ml: 'ml-IN',
  hinglish: 'hi-IN',
};

export interface TranslateOptions {
  sourceLang?: string;
  mode?: 'formal' | 'modern-colloquial' | 'classic-colloquial' | 'code-mixed';
  model?: 'mayura:v1' | 'sarvam-translate:v1';
}

/** Mayura — translation and Hinglish code-mixed transliteration across Indian languages (F10). */
export async function translateText(
  text: string,
  targetLang: string,
  options: TranslateOptions = {},
): Promise<string> {
  const apiKey = getSarvamApiKey();
  const trimmed = text.trim();
  if (!trimmed) return '';

  const key = targetLang.toLowerCase();
  const targetCode = LANG_CODE_MAP[key] ?? targetLang;
  const sourceCode = options.sourceLang
    ? (LANG_CODE_MAP[options.sourceLang.toLowerCase()] ?? options.sourceLang)
    : 'auto';

  const res = await fetch(`${SARVAM_API_BASE}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-subscription-key': apiKey,
    },
    body: JSON.stringify({
      input: trimmed,
      source_language_code: sourceCode,
      target_language_code: targetCode,
      model: options.model ?? 'mayura:v1',
      mode: options.mode ?? (key === 'hinglish' ? 'code-mixed' : 'formal'),
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Sarvam Mayura translate failed (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as { translated_text?: string };
  if (typeof data.translated_text !== 'string') {
    throw new Error('Sarvam Mayura response did not include translated_text');
  }
  return data.translated_text;
}
