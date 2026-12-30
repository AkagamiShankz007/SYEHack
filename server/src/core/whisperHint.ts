import type { HintRequest, HintResult } from '../../../packages/contracts/index.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/** Frozen stall -> hint threshold (5,000 ms). */
export const STALL_HINT_THRESHOLD_MS = 5000;
export const MAX_WHISPER_WORDS = 6;
export const WHISPER_MODEL = 'sarvam-105b';
export const WHISPER_TEMPLATE_MODEL = 'local-template';

const GENERIC_TEMPLATE_NUDGE = 'What detail stands out here?';
const whisperCache = new Map<string, HintResult>();

function hasFiveWordRun(candidate: string, source: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
  const cWords = norm(candidate);
  const sStr = ` ${norm(source).join(' ')} `;
  if (cWords.length < 5) return false;
  for (let i = 0; i <= cWords.length - 5; i += 1) {
    const run = ` ${cWords.slice(i, i + 5).join(' ')} `;
    if (sStr.includes(run)) return true;
  }
  return false;
}

/**
 * Ask Sarvam 105B for a concise (<= 6 words) Socratic nudge from the stalled sentence only.
 * Validates that it does not contain a 5-word verbatim run from the line.
 * When unavailable, returns a fixed generic nudge labelled auxiliaryModel: 'local-template'.
 */
export async function buildSocraticNudge(sentence: string): Promise<{ text: string; auxiliaryModel: string }> {
  const provider = getSemanticProvider();
  const judgeRes = await provider.judge<{ nudge: string }>('whisper-hint', {
    system:
      'Write ONE short Socratic question (at most 6 words) to nudge a reader who paused on this sentence. ' +
      'Never quote the sentence or give away the key answer. Return JSON: { "nudge": "..." }.',
    user: sentence,
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object') return null;
      const nudge = (parsed as { nudge?: unknown }).nudge;
      if (typeof nudge !== 'string') return null;
      const trimmed = nudge.trim();
      if (!trimmed) return null;
      const words = trimmed.split(/\s+/).filter(Boolean);
      if (words.length === 0 || words.length > MAX_WHISPER_WORDS + 2) return null;
      if (hasFiveWordRun(trimmed, sentence)) return null;
      return { nudge: words.slice(0, MAX_WHISPER_WORDS).join(' ') };
    },
  });

  if (!judgeRes.ok) {
    return { text: GENERIC_TEMPLATE_NUDGE, auxiliaryModel: WHISPER_TEMPLATE_MODEL };
  }
  return { text: judgeRes.value.nudge, auxiliaryModel: WHISPER_MODEL };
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
 * Generate or return a cached Socratic whisper hint (F22 / Semantic P9).
 * Only triggers when stallMs >= 5000 ms; caches per (bookId, lineId).
 */
export async function getWhisperHint(request: HintRequest): Promise<HintResult> {
  const startedAt = performance.now();

  if (request.stallMs < STALL_HINT_THRESHOLD_MS) {
    return {
      kind: 'none',
      payload: {},
      source: 'whisper',
      auxiliaryModel: WHISPER_MODEL,
      cached: false,
      budgetUsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  }

  const cacheKey = `${request.bookId}:${request.lineId}`;
  const cached = whisperCache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const generated = await buildSocraticNudge(request.text);
  const result: HintResult = {
    kind: 'whisper',
    payload: {
      text: generated.text,
      caption: generated.auxiliaryModel === WHISPER_MODEL ? '6-word Socratic nudge' : 'Generic reading nudge',
    },
    source: 'whisper',
    auxiliaryModel: generated.auxiliaryModel,
    cached: false,
    budgetUsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
  };

  if (generated.auxiliaryModel === WHISPER_MODEL) {
    whisperCache.set(cacheKey, result);
  }
  return result;
}

export function clearWhisperCache(): void {
  whisperCache.clear();
}
