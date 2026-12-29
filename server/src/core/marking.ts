import { randomUUID } from 'node:crypto';
import type { BookLine, MarkRequest, MarkResult } from '../../../packages/contracts/index.ts';
import { scoreLinesWithPrism, type PrismMode } from '../sarvam/prism.ts';
import { isExactQuoteInSource } from './evidence.ts';
import { findMishearingCandidates, type MishearingCandidate } from './mishearing.ts';
import { applyNumberQuoteLock, extractNumbers } from './numberLock.ts';
import { classifyProbability, meetsFinishThreshold, PRISM_THRESHOLDS } from './thresholds.ts';

function pickBestSpanForLine(lineText: string, answer: string): string {
  const sentences = answer
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return answer;

  const lineTokens = new Set(
    (lineText.toLowerCase().match(/[a-z0-9\u0900-\u0D7F]{3,}/g) ?? []),
  );
  let best = answer;
  let bestScore = -1;
  for (const sent of sentences) {
    const tokens = sent.toLowerCase().match(/[a-z0-9\u0900-\u0D7F]{3,}/g) ?? [];
    const hits = tokens.filter((t) => lineTokens.has(t)).length;
    if (hits > bestScore) {
      bestScore = hits;
      best = sent;
    }
  }
  return bestScore > 0 ? best : answer;
}

export const MAX_MARK_LINES_PER_CALL = 50;

export interface FinishSummary {
  finished: boolean;
  total: number;
  inkCount: number;
  amberCount: number;
  nullCount: number;
  finishQualifiedCount: number;
  thresholds: typeof PRISM_THRESHOLDS;
}

export interface MarkBatchOutput {
  attemptId?: string;
  results: MarkResult[];
  summary: FinishSummary;
  mode: PrismMode;
  mishearings?: MishearingCandidate[];
}

/** Validate a MarkRequest against the frozen contract (packages/contracts/index.ts). */
export function validateMarkRequest(raw: unknown): { ok: true; value: MarkRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const obj = raw as Record<string, unknown>;
  if (typeof obj.bookId !== 'string' || obj.bookId.trim().length === 0) {
    return { ok: false, error: 'bookId must be a non-empty string' };
  }
  if (!Array.isArray(obj.lineIds) || obj.lineIds.length === 0) {
    return { ok: false, error: 'lineIds must be a non-empty array' };
  }
  if (obj.lineIds.length > MAX_MARK_LINES_PER_CALL) {
    return { ok: false, error: `lineIds must contain at most ${MAX_MARK_LINES_PER_CALL} items` };
  }
  if (!obj.lineIds.every((id) => typeof id === 'string' && id.trim().length > 0)) {
    return { ok: false, error: 'Each lineId must be a non-empty string' };
  }
  if (typeof obj.answer !== 'string' || obj.answer.trim().length === 0) {
    return { ok: false, error: 'answer must be a non-empty string' };
  }

  let hesit: number | undefined;
  if (obj.hesit !== undefined) {
    if (typeof obj.hesit !== 'number' || !Number.isFinite(obj.hesit) || obj.hesit < 0 || obj.hesit > 1) {
      return { ok: false, error: 'hesit must be a number in [0, 1]' };
    }
    hesit = obj.hesit;
  }

  let timing: MarkRequest['timing'];
  if (obj.timing !== undefined) {
    if (
      !obj.timing ||
      typeof obj.timing !== 'object' ||
      typeof (obj.timing as Record<string, unknown>).startMs !== 'number' ||
      typeof (obj.timing as Record<string, unknown>).endMs !== 'number'
    ) {
      return { ok: false, error: 'timing must contain numeric startMs and endMs' };
    }
    const t = obj.timing as { startMs: number; endMs: number };
    timing = { startMs: t.startMs, endMs: t.endMs };
  }

  return {
    ok: true,
    value: {
      bookId: obj.bookId.trim(),
      lineIds: obj.lineIds.map((id) => (id as string).trim()),
      answer: obj.answer,
      timing,
      hesit,
    },
  };
}

/**
 * Compute finish() status for a completed batch of MarkResult items (F2).
 * Uses frozen finish threshold (0.900) for high-confidence qualification.
 */
export function finish(results: MarkResult[]): FinishSummary {
  let inkCount = 0;
  let amberCount = 0;
  let nullCount = 0;
  let finishQualifiedCount = 0;

  for (const r of results) {
    if (r.label === 'ink') inkCount += 1;
    else if (r.label === 'amber') amberCount += 1;
    else nullCount += 1;

    if (meetsFinishThreshold(r.prob) && r.label === 'ink') {
      finishQualifiedCount += 1;
    }
  }

  return {
    finished: results.length > 0,
    total: results.length,
    inkCount,
    amberCount,
    nullCount,
    finishQualifiedCount,
    thresholds: PRISM_THRESHOLDS,
  };
}

/**
 * Score a batch of requested lines against the reader's spoken answer.
 * Enforces probabilities-only output + quoted-sentence evidence rule.
 */
export async function markLines(
  request: MarkRequest,
  lines: BookLine[],
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<MarkBatchOutput> {
  const startedAt = performance.now();
  const byId = new Map(lines.map((line) => [line.id, line]));
  const orderedLines = request.lineIds
    .map((id) => byId.get(id))
    .filter((line): line is BookLine => Boolean(line));

  const scores = await scoreLinesWithPrism(request.answer, orderedLines, options);
  const scoreById = new Map(scores.map((s) => [s.lineId, s]));
  const mode: PrismMode = scores.some((s) => s.mode === 'prism') ? 'prism' : 'deterministic-fallback';

  const allSectionNumbers = new Set(orderedLines.flatMap((l) => extractNumbers(l.text)));

  const results: MarkResult[] = orderedLines.map((line) => {
    const score = scoreById.get(line.id);
    const rawProb = score?.prob ?? 0;
    const candidateEvidence = score?.evidence;
    const groundedEvidence = isExactQuoteInSource(line.text, candidateEvidence)
      ? candidateEvidence
      : undefined;

    const { prob, label, state } = classifyProbability(rawProb, Boolean(groundedEvidence));
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    const baseResult: MarkResult = {
      lineId: line.id,
      prob,
      label,
      ...(groundedEvidence ? { evidence: groundedEvidence } : {}),
      state,
      latencyMs,
      mode: score?.mode ?? 'deterministic-fallback',
    };

    // Scope the number/quote-lock guard to the reader's best-matching sentence for this line,
    // and ignore numbers that legitimately belong to other lines in the section.
    const scopedSpan = pickBestSpanForLine(line.text, request.answer);
    const suppressCrossLine = scopedSpan === request.answer && orderedLines.length > 1;
    return applyNumberQuoteLock(
      line.text,
      scopedSpan,
      baseResult,
      suppressCrossLine ? allSectionNumbers : undefined,
    ).result;
  });

  const nonInkIds = new Set(results.filter((r) => r.label !== 'ink').map((r) => r.lineId));
  const mishearings = findMishearingCandidates(orderedLines, request.answer, nonInkIds);

  return {
    attemptId: randomUUID(),
    results,
    summary: finish(results),
    mode,
    ...(mishearings.length > 0 ? { mishearings } : {}),
  };
}
