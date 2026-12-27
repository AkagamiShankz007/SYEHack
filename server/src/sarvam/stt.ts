import { SARVAM_API_BASE, getSarvamApiKey } from './client.ts';

export const SAARAS_REALTIME_WS_URL = 'wss://api.sarvam.ai/speech-to-text-realtime/ws';

export interface SaarasWordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface SaarasTranscriptResult {
  transcript: string;
  languageCode?: string;
  /** Raw unsmoothed word timings (hard API for Chiranth's acoustics). */
  words: SaarasWordTiming[];
}

export interface TranscribeOptions {
  languageCode?: string;
  mode?: 'transcribe' | 'translate' | 'verbatim' | 'translit' | 'codemix';
  filename?: string;
  mimeType?: string;
}

/** Saaras v4 — REST speech-to-text for recall clips (<= 30 s) with raw word timings. */
export async function transcribeAudioClip(
  audioBuffer: Buffer,
  options: TranscribeOptions = {},
): Promise<SaarasTranscriptResult> {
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
  form.append('mode', options.mode ?? 'codemix');
  if (options.languageCode) {
    form.append('language_code', options.languageCode);
  }
  form.append('with_timestamps', 'true');

  const res = await fetch(`${SARVAM_API_BASE}/speech-to-text`, {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
    },
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Sarvam Saaras STT failed (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as {
    transcript?: string;
    language_code?: string;
    timestamps?: {
      words?: string[];
      start_time_seconds?: number[];
      end_time_seconds?: number[];
    };
  };

  const rawWords = data.timestamps?.words ?? [];
  const starts = data.timestamps?.start_time_seconds ?? [];
  const ends = data.timestamps?.end_time_seconds ?? [];

  // Expose raw timings verbatim — never silently smoothed.
  const words: SaarasWordTiming[] = rawWords.map((word, idx) => ({
    word,
    startMs: Math.round((starts[idx] ?? 0) * 1000),
    endMs: Math.round((ends[idx] ?? 0) * 1000),
  }));

  return {
    transcript: data.transcript ?? '',
    languageCode: data.language_code,
    words,
  };
}

/** Build authenticated realtime WS config for Saaras v4 streaming (server-side only). */
export function getSaarasRealtimeConfig(languageCode = 'unknown'): {
  url: string;
  headers: Record<string, string>;
} {
  const apiKey = getSarvamApiKey();
  const url = `${SAARAS_REALTIME_WS_URL}?model=saaras:v4&language_code=${encodeURIComponent(languageCode)}`;
  return {
    url,
    headers: { 'api-subscription-key': apiKey },
  };
}

/** Legacy stub entrypoint kept compatible with existing imports. */
export async function transcribeStream(): Promise<void> {
  getSaarasRealtimeConfig();
  throw new Error('Use getSaarasRealtimeConfig() with WebSocket bridge or transcribeAudioClip() for clips.');
}
