import { randomUUID } from 'node:crypto';
import type { BookLine, MarkRequest, MarkResult } from '../../../packages/contracts/index.ts';
import { cosine } from '../sarvam/embeddings.ts';
import type { UnavailableReason } from '../sarvam/judge.ts';
import { scoreLinesWithPrism } from '../sarvam/prism.ts';
import { arbitratePasses } from './arbitration.ts';
import { selectEvidenceSentence, splitIntoSentences } from './evidence.ts';
import { findMishearingCandidates, type MishearingCandidate } from './mishearing.ts';
import { applyNumberQuoteLock, normalizeQuantities } from './numberLock.ts';
import { simToProbability } from './semanticConfig.ts';
import { getSemanticProvider } from './semanticProvider.ts';
import { classifyProbability, meetsFinishThreshold, PRISM_THRESHOLDS } from './thresholds.ts';

export type MarkingMode = 'prism+semantic' | 'semantic-only' | 'judge-unavailable';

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
  mode: MarkingMode;
  reason?: UnavailableReason;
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

function buildContextWindow(text: string, surface: string, radiusWords = 6): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lowerSurface = surface.toLowerCase();
  const idx = words.findIndex((w) => w.toLowerCase().includes(lowerSurface) || lowerSurface.includes(w.toLowerCase()));
  if (idx < 0) return text;
  const start = Math.max(0, idx - radiusWords);
  const end = Math.min(words.length, idx + radiusWords + 1);
  return words.slice(start, end).join(' ');
}

/**
 * Score a batch of requested lines against the reader's spoken answer using
 * dual-pass semantic judging:
 *   Pass A: Sarvam Prism (sarvam-prism)
 *   Pass B: Sarvam Embeddings (embeddinggemma-2) cosine similarity
 * Both passes must agree for 'ink'; verbatim evidence is selected by cosine similarity.
 * Never falls back to a lexical scorer.
 */
export async function markLines(
  request: MarkRequest,
  lines: BookLine[],
  options: { timeoutMs?: number; fetchImpl?: typeof fetch; visitorId?: string } = {},
): Promise<MarkBatchOutput> {
  const startedAt = performance.now();
  const byId = new Map(lines.map((line) => [line.id, line]));
  const orderedLines = request.lineIds
    .map((id) => byId.get(id))
    .filter((line): line is BookLine => Boolean(line));

  if (orderedLines.length === 0) {
    return {
      attemptId: randomUUID(),
      results: [],
      summary: finish([]),
      mode: 'prism+semantic',
    };
  }

  const provider = getSemanticProvider();
  const lineSentences = orderedLines.map((l) => splitIntoSentences(l.text));
  const flatSentences = lineSentences.flat();

  // Run Prism, embeddings, and quantity normalization concurrently.
  const [prismRes, answerEmbedRes, sentenceEmbedRes, lineEmbedRes, answerQuant] = await Promise.all([
    scoreLinesWithPrism(request.answer, orderedLines, options),
    provider.embed([request.answer], 'query', options),
    provider.embed(flatSentences, 'document', options),
    provider.embed(orderedLines.map((l) => l.text), 'document', options),
    normalizeQuantities(request.answer, { visitorId: options.visitorId }),
  ]);

  const hasEmbeddings =
    answerEmbedRes.ok &&
    sentenceEmbedRes.ok &&
    lineEmbedRes.ok &&
    answerEmbedRes.vectors.length > 0;

  if (!prismRes.available && !hasEmbeddings) {
    return {
      attemptId: randomUUID(),
      results: [],
      summary: finish([]),
      mode: 'judge-unavailable',
      reason: prismRes.reason ?? (!answerEmbedRes.ok ? answerEmbedRes.reason : 'no_key'),
    };
  }

  const mode: MarkingMode = prismRes.available && hasEmbeddings ? 'prism+semantic' : 'semantic-only';

  // Slice sentence vectors back per line.
  const answerVec = answerEmbedRes.ok ? answerEmbedRes.vectors[0] : [];
  const lineVecs = lineEmbedRes.ok ? lineEmbedRes.vectors : [];
  const sentenceVecsByLine: number[][][] = [];
  if (sentenceEmbedRes.ok) {
    let cursor = 0;
    for (const sents of lineSentences) {
      sentenceVecsByLine.push(sentenceEmbedRes.vectors.slice(cursor, cursor + sents.length));
      cursor += sents.length;
    }
  }

  // Semantic number ownership: attribute each answer number mention to its closest line.
  const attributedNumbersByLine = new Map<string, string[]>();
  for (const line of orderedLines) attributedNumbersByLine.set(line.id, []);
  if (hasEmbeddings && answerQuant.mentions.length > 0) {
    const windows = answerQuant.mentions.map((m) => buildContextWindow(request.answer, m.surface, 6));
    const windowEmbeds = await provider.embed(windows, 'query', options);
    if (windowEmbeds.ok) {
      answerQuant.mentions.forEach((m, mIdx) => {
        const wVec = windowEmbeds.vectors[mIdx];
        if (!wVec || wVec.length === 0) return;
        let bestLineId = orderedLines[0].id;
        let bestSim = -1;
        orderedLines.forEach((line, lIdx) => {
          const sim = cosine(wVec, lineVecs[lIdx] ?? []);
          if (sim > bestSim) {
            bestSim = sim;
            bestLineId = line.id;
          }
        });
        attributedNumbersByLine.get(bestLineId)?.push(m.value);
      });
    }
  }

  const sourceQuants = await Promise.all(
    orderedLines.map((line) => normalizeQuantities(line.text, { visitorId: options.visitorId })),
  );

  const results: MarkResult[] = orderedLines.map((line, idx) => {
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    const evResult = hasEmbeddings
      ? selectEvidenceSentence(line.text, answerVec, sentenceVecsByLine[idx] ?? [])
      : { evidence: undefined, sim: 0 };
    const passBProb = hasEmbeddings ? simToProbability(evResult.sim) : 0;
    const prismScore = prismRes.scores.get(line.id);

    let result: MarkResult;
    if (prismRes.available && prismScore && hasEmbeddings) {
      const arb = arbitratePasses(
        { prob: prismScore.prob, evidence: evResult.evidence },
        { prob: passBProb, evidence: evResult.evidence },
        line.text,
      );
      result = {
        lineId: line.id,
        prob: arb.prob,
        label: arb.label,
        ...(arb.evidence ? { evidence: arb.evidence } : {}),
        state: arb.state,
        latencyMs,
        mode,
        ...({ semantic: { sim: Math.round(evResult.sim * 1000) / 1000, passBProb } } as Record<string, unknown>),
      } as MarkResult;
    } else if (hasEmbeddings) {
      // Semantic-only degraded mode: cap at 'amber', NEVER emit 'ink'.
      const classified = classifyProbability(Math.min(passBProb, PRISM_THRESHOLDS.ink - 0.01), Boolean(evResult.evidence));
      result = {
        lineId: line.id,
        prob: classified.prob,
        label: classified.label,
        ...(evResult.evidence ? { evidence: evResult.evidence } : {}),
        state: classified.state,
        latencyMs,
        mode: 'semantic-only',
        ...({ semantic: { sim: Math.round(evResult.sim * 1000) / 1000, passBProb } } as Record<string, unknown>),
      } as MarkResult;
    } else {
      // Prism-only without embeddings: cap at 'amber' because semantic evidence selection unavailable.
      const classified = classifyProbability(Math.min(prismScore?.prob ?? 0, PRISM_THRESHOLDS.ink - 0.01), false);
      result = {
        lineId: line.id,
        prob: classified.prob,
        label: classified.label,
        state: classified.state,
        latencyMs,
        mode: 'semantic-only',
      } as MarkResult;
    }

    const ownedAnswerNums = attributedNumbersByLine.get(line.id) ?? answerQuant.numbers;
    return applyNumberQuoteLock(line.text, request.answer, result, {
      sourceNumbersOverride: sourceQuants[idx].numbers,
      answerNumbersOverride: ownedAnswerNums,
    }).result;
  });

  const nonInkIds = new Set(results.filter((r) => r.label !== 'ink').map((r) => r.lineId));
  const mishearings = await findMishearingCandidates(orderedLines, request.answer, nonInkIds);

  return {
    attemptId: randomUUID(),
    results,
    summary: finish(results),
    mode,
    ...(mishearings.length > 0 ? { mishearings } : {}),
  };
}
