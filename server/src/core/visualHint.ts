import type { HintRequest, HintResult } from '../../../packages/contracts/index.ts';
import { getWhisperHint, STALL_HINT_THRESHOLD_MS } from './whisperHint.ts';

/**
 * Image / visual hint engine (F23 — signature feature).
 *
 * Privacy: accepts ONLY HintRequest (stalled sentence + bookId, never full transcript).
 * Auxiliary model rule: always sets auxiliaryModel clearly so Sarvam remains the core stack.
 * Order: cache -> concrete entity web search ('found') -> HF generation ('generated') -> F22 whisper ('whisper').
 */

export const VISUAL_HINT_AUX_MODEL = 'auxiliary-visual-cue-v1 (non-Sarvam helper)';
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

const CONCRETE_ENTITY_PATTERNS: Array<{ pattern: RegExp; entity: string; caption: string }> = [
  { pattern: /\bhoneybee\b/i, entity: 'honeybee', caption: 'Visual cue: honeybee' },
  { pattern: /\bwasp\b/i, entity: 'wasp', caption: 'Visual cue: wasp' },
  { pattern: /\bbrass bell\b/i, entity: 'brass bell', caption: 'Visual cue: brass station bell' },
  { pattern: /\blantern\b/i, entity: 'lantern', caption: 'Visual cue: glowing lantern' },
  { pattern: /\btrain\b/i, entity: 'train', caption: 'Visual cue: morning train' },
  { pattern: /\bkettle\b/i, entity: 'kettle', caption: 'Visual cue: boiling kettle' },
  { pattern: /\bnotebook\b/i, entity: 'notebook', caption: 'Visual cue: pocket notebook' },
  { pattern: /\briver\b/i, entity: 'river', caption: 'Visual cue: misty river' },
  { pattern: /\bgroundnuts?\b/i, entity: 'groundnuts', caption: 'Visual cue: roasted groundnuts' },
  { pattern: /\bmustard\b/i, entity: 'mustard leaf', caption: 'Visual cue: wild mustard leaves' },
];

const visualCache = new Map<string, HintResult>();
const sessionBudgetUsed = new Map<string, number>();
const hintLog: HintLogEntry[] = [];

/** Extract a concrete drawable/searchable entity from the stalled sentence, or null if too abstract. */
export function extractConcreteEntity(sentence: string): { entity: string; caption: string } | null {
  for (const item of CONCRETE_ENTITY_PATTERNS) {
    if (item.pattern.test(sentence)) {
      return { entity: item.entity, caption: item.caption };
    }
  }
  return null;
}

/** Generate a tiny inline SVG data URI placeholder when an image search resolves locally without network. */
function makeLocalCueSvg(label: string): VisualCueAsset {
  const safe = label.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" rx="12" fill="#f2eadc" stroke="#dfd5c5"/><text x="160" y="96" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#1e1a16">${safe}</text></svg>`;
  return {
    imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    attribution: 'Local visual cue card (auxiliary helper)',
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

/**
 * Resolve a visual or whisper hint for a stalled line.
 * Respects stallMs >= 5000, per-line caching, and per-session budget cap.
 */
export async function resolveVisualHint(
  request: HintRequest,
  adapters: VisualHintAdapters = {},
): Promise<HintResult> {
  if (request.stallMs < STALL_HINT_THRESHOLD_MS) {
    const none: HintResult = {
      kind: 'none',
      payload: {},
      source: 'whisper',
      auxiliaryModel: VISUAL_HINT_AUX_MODEL,
      cached: false,
      budgetUsedMs: 0,
    };
    return none;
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
    const fallback = getWhisperHint(request);
    recordHintLog(request, fallback);
    return fallback;
  }

  const startedAt = performance.now();
  const concrete = extractConcreteEntity(request.text);

  if (concrete) {
    // 1) Try web image search adapter first.
    if (adapters.searchImage) {
      const found = await adapters.searchImage(concrete.entity, request.text).catch(() => null);
      if (found) {
        const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
        sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
        const result: HintResult = {
          kind: 'image',
          payload: found,
          source: 'found',
          auxiliaryModel: VISUAL_HINT_AUX_MODEL,
          cached: false,
          budgetUsedMs,
        };
        visualCache.set(cacheKey, result);
        recordHintLog(request, result);
        return result;
      }
    }

    // 2) Try generation adapter (e.g. HuggingFace space) when search fails.
    if (adapters.generateImage) {
      const generated = await adapters.generateImage(concrete.entity, request.text).catch(() => null);
      if (generated) {
        const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
        sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
        const result: HintResult = {
          kind: 'image',
          payload: generated,
          source: 'generated',
          auxiliaryModel: VISUAL_HINT_AUX_MODEL,
          cached: false,
          budgetUsedMs,
        };
        visualCache.set(cacheKey, result);
        recordHintLog(request, result);
        return result;
      }
    }

    // 3) Default offline-safe visual cue card for recognized concrete entities.
    const localCue = makeLocalCueSvg(concrete.entity);
    const budgetUsedMs = Math.max(1, Math.round(performance.now() - startedAt));
    sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
    const result: HintResult = {
      kind: 'image',
      payload: localCue,
      source: 'generated',
      auxiliaryModel: VISUAL_HINT_AUX_MODEL,
      cached: false,
      budgetUsedMs,
    };
    visualCache.set(cacheKey, result);
    recordHintLog(request, result);
    return result;
  }

  // 4) Concept too abstract for an image -> fall back to F22 Socratic whisper.
  const whisper = getWhisperHint(request);
  const budgetUsedMs = Math.max(whisper.budgetUsedMs, Math.round(performance.now() - startedAt));
  sessionBudgetUsed.set(request.sessionId, usedSoFar + budgetUsedMs);
  const result: HintResult = { ...whisper, budgetUsedMs };
  visualCache.set(cacheKey, result);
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
