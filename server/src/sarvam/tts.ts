import { SARVAM_API_BASE, getSarvamApiKey } from './client.ts';

const LANG_CODE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  hinglish: 'hi-IN',
};

export const BULBUL_DEFAULT_SPEAKERS: Record<string, string> = {
  en: 'shubh_en_narration',
  hi: 'roopa_hi_narration',
  kn: 'chaitra_kn_narration',
  ta: 'gokul_ta_narration',
  te: 'kavitha_te_narration',
  bn: 'roopa_bn_conversational',
  mr: 'mrunal_mr_narration',
  hinglish: 'shubh_enhi_companion',
};

export interface SynthesizeOptions {
  speaker?: string;
  model?: 'bulbul:v4-flash' | 'bulbul:v3';
  pace?: number;
}

/** Bulbul v4 Flash — synthesize read-along and recap audio in the chosen language. */
export async function synthesizeSpeech(
  text: string,
  language: string,
  options: SynthesizeOptions = {},
): Promise<Buffer> {
  const apiKey = getSarvamApiKey();
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Cannot synthesize empty text');
  }

  const key = language.toLowerCase();
  const targetLanguageCode = LANG_CODE_MAP[key] ?? language;
  const speaker = options.speaker ?? BULBUL_DEFAULT_SPEAKERS[key] ?? 'ananya';
  const model = options.model ?? 'bulbul:v4-flash';

  const res = await fetch(`${SARVAM_API_BASE}/text-to-speech`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-subscription-key': apiKey,
    },
    body: JSON.stringify({
      text: trimmed,
      target_language_code: targetLanguageCode,
      speaker,
      model,
      pace: options.pace ?? 1.0,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Sarvam Bulbul TTS failed (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as { audios?: string[] };
  const firstAudio = data.audios?.[0];
  if (!firstAudio) {
    throw new Error('Sarvam Bulbul TTS response did not include audio data');
  }
  return Buffer.from(firstAudio, 'base64');
}
