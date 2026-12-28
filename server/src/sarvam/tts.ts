import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';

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

export const BULBUL_FALLBACK_SPEAKER = 'shubh_enhi_ads';

export const BULBUL_DEFAULT_SPEAKERS: Record<string, string> = {
  en: 'shubh_en_narration',
  hi: 'roopa_hi_narration',
  kn: 'chaitra_kn_narration',
  ta: 'gokul_ta_narration',
  te: 'kavitha_te_narration',
  bn: 'roopa_bn_conversational',
  mr: 'mrunal_mr_narration',
  ml: 'shubh_enhi_ads',
  hinglish: 'shubh_enhi_ads',
};

export interface SynthesizeOptions {
  speaker?: string;
  model?: 'bulbul:v4-flash' | 'bulbul:v3';
  pace?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Bulbul v4 Flash — synthesize read-along and recap audio (WP2 / §3 contract).
 * Uses `language_code`, `output_audio_codec: "mp3"`, `enable_preprocessing: true`.
 * Retries once with `shubh_enhi_ads` if the speaker id is rejected by v4-flash.
 */
export async function synthesizeSpeech(
  text: string,
  language: string,
  options: SynthesizeOptions = {},
): Promise<Buffer> {
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  const apiKey = getSarvamApiKey();
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Cannot synthesize empty text');
  }

  const key = language.toLowerCase();
  const languageCode = LANG_CODE_MAP[key] ?? language;
  const speaker = options.speaker ?? BULBUL_DEFAULT_SPEAKERS[key] ?? BULBUL_FALLBACK_SPEAKER;
  const model = options.model ?? 'bulbul:v4-flash';
  const fetchFn = options.fetchImpl ?? fetch;

  const callTts = async (chosenSpeaker: string) =>
    fetchFn(`${SARVAM_API_BASE}/text-to-speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        text: trimmed.slice(0, 2500),
        language_code: languageCode,
        speaker: chosenSpeaker,
        model,
        pace: options.pace ?? 1.0,
        output_audio_codec: 'mp3',
        enable_preprocessing: true,
      }),
      signal: AbortSignal.timeout(15000),
    });

  const startedAt = performance.now();
  let res = await callTts(speaker);

  if (res.status === 400 && speaker !== BULBUL_FALLBACK_SPEAKER) {
    const errText = await res.text().catch(() => '');
    if (/speaker/i.test(errText)) {
      res = await callTts(BULBUL_FALLBACK_SPEAKER);
    } else {
      throw classifySarvamHttpError(res.status, errText, res.headers);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw classifySarvamHttpError(res.status, errText, res.headers);
  }

  const data = (await res.json()) as { request_id?: string; audios?: string[] };
  recordUsage({
    product: 'bulbul',
    model,
    requestId: data.request_id,
    chars: trimmed.length,
    latencyMs: Math.round(performance.now() - startedAt),
    estimatedInr: trimmed.length * SARVAM_RATES_INR.ttsPerChar,
    ok: true,
  });

  const firstAudio = data.audios?.[0];
  if (!firstAudio) {
    throw new Error('Sarvam Bulbul TTS response did not include audio data');
  }
  return Buffer.from(firstAudio, 'base64');
}
