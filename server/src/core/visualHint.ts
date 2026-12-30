import type { HintRequest, HintResult } from '../../../packages/contracts/index.ts';
import { getSemanticProvider } from './semanticProvider.ts';
import { getWhisperHint, STALL_HINT_THRESHOLD_MS, WHISPER_MODEL } from './whisperHint.ts';

/**
 * Visual cue hint engine (F23 / Semantic P9).
 * Privacy: accepts ONLY HintRequest (stalled sentence + bookId, never full transcript).
 * Entity extraction uses Sarvam 105B (never a hardcoded regex list).
 */

export const VISUAL_HINT_MODEL = 'sarvam-105b';
export const SESSION_HINT_BUDGET_MS = 10_000;

export interface HintLogEntry {
  sessionId: string;
  bookId: string;
  lineId: string;
  source: HintResult['source'];
  auxiliaryModel: string;
  cached: boolean;
  budgetUsedMs: number;
  ts: string;
}

export interface VisualCueAsset {
  imageUrl: string;
  attribution: string;
  caption: string;
}

export interface VisualHintAdapters {
  searchImage?: (entity: string, sentence: string) => Promise<VisualCueAsset | null>;
  generateImage?: (entity: string, sentence: string) => Promise<VisualCueAsset | null>;
}

const visualCache = new Map<string, HintResult>();
const sessionBudgetUsed = new Map<string, number>();
const hintLog: HintLogEntry[] = [];

/**
 * Extract the single most concrete drawable thing in the sentence via Sarvam 105B,
 * validated to appear verbatim in the sentence and be at most 4 words.
 */
export async function extractConcreteEntity(
  sentence: string,
): Promise<{ entity: string; caption: string } | null> {
  const provider = getSemanticProvider();
  const judgeRes = await provider.judge<{ entity: string | null }>('visual-entity', {
    system:
      'Pick the single most concrete, drawable physical object or animal mentioned in this sentence (at most 4 words, exact substring of the sentence), or null if abstract. ' +
      'Return JSON: { "entity": "<substring or null>" }.',
    user: sentence,
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object') return null;
      const entity = (parsed as { entity?: unknown }).entity;
      if (entity === null) return { entity: null };
      if (typeof entity !== 'string') return null;
      const trimmed = entity.trim();
      if (!trimmed) return { entity: null };
      if (trimmed.split(/\s+/).length > 4) return null;
      if (!sentence.toLowerCase().includes(trimmed.toLowerCase())) return null;
      return { entity: trimmed };
    },
  });

  if (!judgeRes.ok || !judgeRes.value.entity) return null;
  const entity = judgeRes.value.entity;
  return { entity, caption: `Visual cue: ${entity}` };
}

function makeLocalCueSvg(label: string): VisualCueAsset {
  const safe = label.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" rx="12" fill="#f2eadc" stroke="#dfd5c5"/><text x="160" y="96" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#1e1a16">${safe}</text></svg>`;
  return {
    imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    attribution: 'Local cue card',
    caption: `Visual cue: ${safe}`,
  };
}

function recordHintLog(req: HintRequest, result: HintResult): void {
  hintLog.push({
    sessionId: req.sessionId,
    bookId: req.bookId,
    lineId: req.lineId,
    source: result.source,
    auxiliaryModel: result.auxiliaryModel,
    cached: result.cached,
    budgetUsedMs: result.budgetUsedMs,
    ts: new Date().toISOString(),
  });
}

export async function resolveVisualHint(
  request: HintRequest,
  adapters: VisualHintAdapters = {},
): Promise<HintResult> {
  if (request.stallMs < STALL_HINT_THRESHOLD_MS) {
    return {
      kind: 'none',
      payload: {},
      source: 'whisper',
      auxiliaryModel: VISUAL_HINT_MODEL,
      cached: false,
      budgetUsedMs: 0,
    };
  }

  const cacheKey = `${request.bookId}:${request.lineId}`;
  const cached = visualCache.get(cacheKey);
  if (cached) {
    const hit: HintResult = { ...cached, cached: true };
    recordHintLog(request, hit);
    return hit;
  }

  const usedSoFar = sessionBudgetUsed.get(request.sessionId) ?? 0;
  if (usedSoFar >= SESSION_HINT_BUDGET_MS) {
    const fallback = await getWhisperHint(request);
    recordHintLog(request, fallback);
    return fallback;
  }

  const startedAt = performance.now();
  const concrete = await extractConcreteEntity(request.text);

  if (concrete) {
    if (adapters.searchImage) {
      const found = await adapters.searchImage(concrete.entity, request.text).catch(() => null);
      if (found) {
        const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
        sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
        const result: HintResult = {
          kind: 'image',
          payload: found,
          source: 'found',
          auxiliaryModel: VISUAL_HINT_MODEL,
          cached: false,
          budgetUsedMs,
        };
        visualCache.set(cacheKey, result);
        recordHintLog(request, result);
        return result;
      }
    }

    if (adapters.generateImage) {
      const generated = await adapters.generateImage(concrete.entity, request.text).catch(() => null);
      if (generated) {
        const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
        sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
        const result: HintResult = {
          kind: 'image',
          payload: generated,
          source: 'generated',
          auxiliaryModel: VISUAL_HINT_MODEL,
          cached: false,
          budgetUsedMs,
        };
        visualCache.set(cacheKey, result);
        recordHintLog(request, result);
        return result;
      }
    }

    const localCue = makeLocalCueSvg(concrete.entity);
    const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
    sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
    const result: HintResult = {
      kind: 'image',
      payload: localCue,
      source: 'generated',
      auxiliaryModel: VISUAL_HINT_MODEL,
      cached: false,
      budgetUsedMs,
    };
    visualCache.set(cacheKey, result);
    recordHintLog(request, result);
    return result;
  }

  const whisper = await getWhisperHint(request);
  const budgetUsedMs = Math.max(whisper.budgetUsedMs, Math.round(performance.now() - startedAt));
  sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
  const result: HintResult = { ...whisper, budgetUsedMs };
  if (whisper.auxiliaryModel === WHISPER_MODEL) {
    visualCache.set(cacheKey, result);
  }
  recordHintLog(request, result);
  return result;
}

export function getHintAuditLog(): HintLogEntry[] {
  return [...hintLog];
}

export function clearVisualHintState(): void {
  visualCache.clear();
  sessionBudgetUsed.clear();
  hintLog.length = 0;
}
