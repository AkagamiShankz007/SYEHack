import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';

export const SAARAS_REALTIME_WS_URL = 'wss://api.sarvam.ai/speech-to-text-realtime/ws';

export interface SaarasWordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface SaarasTranscriptResult {
  transcript: string;
  languageCode?: string;
  requestId?: string;
  /** Raw unsmoothed word timings (hard API for hesitation metrics). */
  words: SaarasWordTiming[];
}

export interface TranscribeOptions {
  languageCode?: string;
  mode?: 'transcribe' | 'translate' | 'verbatim' | 'translit' | 'codemix';
  filename?: string;
  mimeType?: string;
  fetchImpl?: typeof fetch;
}

/** Saaras v4 — REST speech-to-text for recall clips (<= 30 s) with `timestamp_granularity=word`. */
export async function transcribeAudioClip(
  audioBuffer: Buffer,
  options: TranscribeOptions = {},
): Promise<SaarasTranscriptResult> {
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  const apiKey = getSarvamApiKey();
  if (!audioBuffer || audioBuffer.length === 0) {
    throw new Error('Cannot transcribe empty audio buffer');
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(audioBuffer)], {
    type: options.mimeType ?? 'audio/wav',
  });
  form.append('file', blob, options.filename ?? 'recall.wav');
  form.append('model', 'saaras:v4');
  form.append('mode', options.mode ?? 'verbatim');
  if (options.languageCode && options.languageCode !== 'unknown') {
    form.append('language_code', options.languageCode);
  }
  form.append('timestamp_granularity', 'word');

  const fetchFn = options.fetchImpl ?? fetch;
  const startedAt = performance.now();
  const res = await fetchFn(`${SARVAM_API_BASE}/speech-to-text`, {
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
    language_code?: string;
    words?: Array<{ text?: string; word?: string; start?: number; end?: number; start_s?: number; end_s?: number }>;
    timestamps?: {
      words?: string[];
      start_time_seconds?: number[];
      end_time_seconds?: number[];
    };
  };

  let words: SaarasWordTiming[] = [];
  if (Array.isArray(data.words) && data.words.length > 0) {
    words = data.words.map((w) => ({
      word: w.text ?? w.word ?? '',
      startMs: Math.round((w.start ?? w.start_s ?? 0) * 1000),
      endMs: Math.round((w.end ?? w.end_s ?? 0) * 1000),
    }));
  } else if (data.timestamps?.words) {
    const starts = data.timestamps.start_time_seconds ?? [];
    const ends = data.timestamps.end_time_seconds ?? [];
    words = data.timestamps.words.map((word, idx) => ({
      word,
      startMs: Math.round((starts[idx] ?? 0) * 1000),
      endMs: Math.round((ends[idx] ?? 0) * 1000),
    }));
  }

  recordUsage({
    product: 'saaras',
    model: 'saaras:v4',
    requestId: data.request_id,
    latencyMs: Math.round(performance.now() - startedAt),
    estimatedInr: 10 * SARVAM_RATES_INR.sttPerSecond,
    ok: true,
  });

  return {
    transcript: data.transcript ?? '',
    languageCode: data.language_code,
    requestId: data.request_id,
    words,
  };
}

/** Build authenticated realtime WS config for Saaras v4 streaming (transcribe/codemix so numbers become digits). */
export function getSaarasRealtimeConfig(languageCode = 'auto', mode: 'transcribe' | 'codemix' = 'transcribe'): {
  url: string;
  headers: Record<string, string>;
} {
  const apiKey = getSarvamApiKey();
  const safeLang = !languageCode || languageCode === 'unknown' ? 'auto' : languageCode === 'od-IN' ? 'or-IN' : languageCode;
  const params = new URLSearchParams({
    model: 'saaras:v4',
    language_code: safeLang,
    mode,
    stream_type: 'balanced',
    endpointing: 'manual',
    encoding: 'linear16',
    sample_rate: '16000',
    return_timestamps: 'true',
    timestamp_granularity: 'word',
  });
  return {
    url: `${SAARAS_REALTIME_WS_URL}?${params.toString()}`,
    headers: { 'api-subscription-key': apiKey },
  };
}
