import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';
import { resolveSarvamLanguageCode } from './languages.ts';

export interface DictateResult {
  requestId?: string;
  transcript: string;
  text: string;
  degraded?: string | null;
}

/**
 * Sarvam Dictate — cleans spoken transcripts (punctuation, fillers removed, numbers as digits).
 * IMPORTANT: No trailing slash on /v2/dictate (§6.3).
 */
export async function cleanWithDictate(
  audioBuffer: Buffer,
  options: { language?: string; vocabulary?: string[]; mimeType?: string; fetchImpl?: typeof fetch } = {},
): Promise<DictateResult> {
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  const apiKey = getSarvamApiKey();
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(audioBuffer)], { type: options.mimeType ?? 'audio/wav' }),
    'recall.wav',
  );
  if (options.language) {
    form.append('language_code', resolveSarvamLanguageCode(options.language, 'dictate'));
  }
  form.append('mode', 'transcribe');
  if (options.vocabulary && options.vocabulary.length > 0) {
    form.append('vocabulary', JSON.stringify(options.vocabulary.slice(0, 50)));
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const startedAt = performance.now();
  const res = await fetchFn(`${SARVAM_API_BASE}/v2/dictate`, {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey },
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw classifySarvamHttpError(res.status, errText, res.headers);
  }

  const data = (await res.json()) as {
    request_id?: string;
    transcript?: string;
    text?: string;
    degraded?: string | null;
  };

  recordUsage({
    product: 'saaras',
    model: 'dictate-v1',
    requestId: data.request_id,
    latencyMs: Math.round(performance.now() - startedAt),
    estimatedInr: data.degraded ? 0 : 10 * SARVAM_RATES_INR.dictatePerSecond,
    ok: true,
  });

  return {
    requestId: data.request_id,
    transcript: data.transcript ?? '',
    text: data.text ?? data.transcript ?? '',
    degraded: data.degraded,
  };
}
