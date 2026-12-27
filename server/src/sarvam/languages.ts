/**
 * Language code router for Sarvam APIs (§6.10).
 * Odia uses `od-IN` on REST STT/TTS/Translate/DocAI, and `or-IN` on realtime STT & Dictate.
 */
export type SarvamSurface = 'rest_stt' | 'realtime_stt' | 'dictate' | 'tts' | 'translate' | 'docai';

const BASE_LANG_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  pa: 'pa-IN',
  ml: 'ml-IN',
  or: 'od-IN',
  od: 'od-IN',
  hinglish: 'hi-IN',
};

export function resolveSarvamLanguageCode(lang: string, surface: SarvamSurface): string {
  const normalized = lang.trim().toLowerCase();
  const bcp = BASE_LANG_MAP[normalized] ?? lang;

  const isOdia = bcp === 'od-IN' || bcp === 'or-IN';
  if (isOdia) {
    return surface === 'realtime_stt' || surface === 'dictate' ? 'or-IN' : 'od-IN';
  }
  return bcp;
}
