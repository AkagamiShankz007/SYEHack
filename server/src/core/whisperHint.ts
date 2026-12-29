import type { HintRequest, HintResult } from '../../../packages/contracts/index.ts';
import { tokenizeContentWords } from './evidence.ts';

/** Frozen stall -> hint threshold (5,000 ms). */
export const STALL_HINT_THRESHOLD_MS = 5000;
export const MAX_WHISPER_WORDS = 6;
export const WHISPER_AUX_MODEL = 'auxiliary-socratic-whisper-v1';

const whisperCache = new Map<string, HintResult>();

/**
 * Build a concise (<= 6 words) Socratic nudge that points toward context
 * without ever revealing the full stalled sentence verbatim.
 */
export function buildSocraticNudge(sentence: string): string {
  const tokens = tokenizeContentWords(sentence);
  const anchor = tokens[0] ?? 'scene';

  if (/\d+/.test(sentence)) {
    return 'Pause, which exact number appears here?';
  }
  if (/\b(why|because|when|before|after)\b/i.test(sentence)) {
    return 'What happened right before this moment?';
  }
  if (anchor.length >= 4) {
    return `Recall the detail linked to "${anchor}".`;
  }
  return 'What image stood out in this line?';
}

/** Validate a HintRequest against the frozen privacy-scoped contract. */
export function validateHintRequest(raw: unknown): { ok: true; value: HintRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.lineId !== 'string' || !obj.lineId.trim()) {
    return { ok: false, error: 'lineId must be a non-empty string' };
  }
  if (typeof obj.bookId !== 'string' || !obj.bookId.trim()) {
    return { ok: false, error: 'bookId must be a non-empty string' };
  }
  if (typeof obj.text !== 'string' || !obj.text.trim()) {
    return { ok: false, error: 'text must be a non-empty string (only the stalled sentence)' };
  }
  if (typeof obj.stallMs !== 'number' || !Number.isFinite(obj.stallMs) || obj.stallMs < 0) {
    return { ok: false, error: 'stallMs must be a non-negative number' };
  }
  if (typeof obj.sessionId !== 'string' || !obj.sessionId.trim()) {
    return { ok: false, error: 'sessionId must be a non-empty string' };
  }

  return {
    ok: true,
    value: {
      lineId: obj.lineId.trim(),
      bookId: obj.bookId.trim(),
      text: obj.text.trim(),
      stallMs: obj.stallMs,
      sessionId: obj.sessionId.trim(),
    },
  };
}

/**
 * Generate or return a cached Socratic whisper hint (F22).
 * Only triggers when stallMs >= 5000 ms; caches per (bookId, lineId).
 */
export function getWhisperHint(request: HintRequest): HintResult {
  const startedAt = performance.now();

  if (request.stallMs < STALL_HINT_THRESHOLD_MS) {
    return {
      kind: 'none',
      payload: {},
      source: 'whisper',
      auxiliaryModel: WHISPER_AUX_MODEL,
      cached: false,
      budgetUsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  }

  const cacheKey = `${request.bookId}:${request.lineId}`;
  const cached = whisperCache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const rawText = buildSocraticNudge(request.text);
  const words = rawText.split(/\s+/).slice(0, MAX_WHISPER_WORDS);
  const nudge = words.join(' ');

  const result: HintResult = {
    kind: 'whisper',
    payload: {
      text: nudge,
      caption: '6-word Socratic nudge (auxiliary helper)',
    },
    source: 'whisper',
    auxiliaryModel: WHISPER_AUX_MODEL,
    cached: false,
    budgetUsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
  };

  whisperCache.set(cacheKey, result);
  return result;
}

export function clearWhisperCache(): void {
  whisperCache.clear();
}
