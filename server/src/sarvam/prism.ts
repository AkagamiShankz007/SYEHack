import type { BookLine } from '../../../packages/contracts/index.ts';
import { extractEvidenceSentence, tokenizeContentWords } from '../core/evidence.ts';
import { normalizeProb, PRISM_THRESHOLDS } from '../core/thresholds.ts';
import {
  classifySarvamHttpError,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
} from './client.ts';

export type PrismMode = 'prism' | 'deterministic-fallback';

export interface PrismQuestion {
  type: 'noul';
  instructions: string;
  criteria: { true: string; false: string };
}

export interface PrismLineScore {
  lineId: string;
  prob: number;
  evidence?: string;
  mode: PrismMode;
  requestId?: string;
}

/**
 * Build one Decisions API `noul` question for a book line (WP2 / §3 contract).
 * Only allowed keys inside a question: type, instructions, criteria.
 */
export function buildPrismQuestion(line: BookLine): PrismQuestion {
  return {
    type: 'noul',
    instructions:
      `The passage is what the reader just read. The retell is what they said afterwards, in their own words and possibly in another language. ` +
      `Answer yes only if the retell expresses the specific idea of this line: ${line.text}. ` +
      `A related idea from a different line, a vague summary that could fit many lines, or a contradiction is a no.`,
    criteria: {
      true: "The retell states this line's idea.",
      false: 'The retell does not.',
    },
  };
}

/**
 * Deterministic local lexical-overlap scorer used when SARVAM_API_KEY is unset
 * or when upstream Prism is unreachable (honestly tagged deterministic-fallback).
 */
export function scoreLineDeterministic(line: BookLine, answer: string): PrismLineScore {
  const lineTokens = tokenizeContentWords(line.text);
  const answerSet = new Set(tokenizeContentWords(answer));

  if (lineTokens.length === 0 || answerSet.size === 0) {
    return { lineId: line.id, prob: 0, mode: 'deterministic-fallback' };
  }

  let matched = 0;
  for (const token of lineTokens) {
    if (answerSet.has(token)) matched += 1;
  }

  const recallRatio = matched / lineTokens.length;
  const lineNumbers = line.text.match(/\d+/g) ?? [];
  const answerNumbers = new Set(answer.match(/\d+/g) ?? []);
  const missingNumber = lineNumbers.some((n) => !answerNumbers.has(n));

  let rawProb = recallRatio;
  if (missingNumber && rawProb >= PRISM_THRESHOLDS.ink) {
    rawProb = PRISM_THRESHOLDS.ink - 0.05;
  }

  return {
    lineId: line.id,
    prob: normalizeProb(rawProb),
    evidence: extractEvidenceSentence(line.text, answer, 0.25),
    mode: 'deterministic-fallback',
  };
}

interface SystemOneResponse {
  model?: string;
  request_id?: string;
  answers?: Record<string, { noul?: number }>;
  usage?: { input_tokens?: number };
}

/**
 * Call Sarvam Prism via POST /v2/systemone (one request per retell, short keys L0..Ln).
 * Retries once on 429/5xx honouring Retry-After; never retries 402; falls back honestly.
 */
export async function scoreLinesWithPrism(
  answer: string,
  lines: BookLine[],
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<PrismLineScore[]> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey || isCreditsBreakerOpen() || lines.length === 0) {
    return lines.map((line) => scoreLineDeterministic(line, answer));
  }

  const timeoutMs = options.timeoutMs ?? 15_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const keyToLineId = new Map<string, string>();
  const questions: Record<string, PrismQuestion> = {};
  lines.forEach((line, idx) => {
    const qKey = `L${idx}`;
    keyToLineId.set(qKey, line.id);
    questions[qKey] = buildPrismQuestion(line);
  });

  const body = JSON.stringify({
    model: 'sarvam-prism',
    state: JSON.stringify({
      passage: lines.map((l) => l.text).join('\n'),
      retell: answer,
    }),
    questions,
  });

  const attempt = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(`${SARVAM_API_BASE}/v2/systemone`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey,
        },
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const startedAt = performance.now();
  try {
    let response = await attempt();
    if (response.status === 429 || response.status >= 500) {
      const classified = classifySarvamHttpError(response.status, '', response.headers);
      const waitMs = Math.min(classified.retryAfterMs ?? 250, 2000);
      await new Promise((r) => setTimeout(r, waitMs));
      response = await attempt();
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      const err = classifySarvamHttpError(response.status, errText, response.headers);
      recordUsage({
        product: 'prism',
        model: 'sarvam-prism',
        requestId: err.requestId,
        latencyMs: Math.round(performance.now() - startedAt),
        estimatedInr: 0,
        ok: false,
      });
      return lines.map((line) => scoreLineDeterministic(line, answer));
    }

    const payload = (await response.json()) as SystemOneResponse;
    const requestId =
      payload.request_id ??
      response.headers.get('x-request-id') ??
      response.headers.get('request-id') ??
      undefined;
    const inputTokens = payload.usage?.input_tokens ?? 0;

    recordUsage({
      product: 'prism',
      model: 'sarvam-prism',
      requestId,
      inputTokens,
      latencyMs: Math.round(performance.now() - startedAt),
      estimatedInr: (inputTokens / 1_000_000) * SARVAM_RATES_INR.prismInputPer1M,
      ok: true,
    });

    const answers = payload.answers ?? {};
    return lines.map((line, idx) => {
      const qKey = `L${idx}`;
      const prob = answers[qKey]?.noul;
      if (typeof prob !== 'number' || !Number.isFinite(prob)) {
        return scoreLineDeterministic(line, answer);
      }
      return {
        lineId: line.id,
        prob: normalizeProb(prob),
        evidence: extractEvidenceSentence(line.text, answer, 0.25),
        mode: 'prism',
        requestId,
      };
    });
  } catch {
    recordUsage({
      product: 'prism',
      model: 'sarvam-prism',
      latencyMs: Math.round(performance.now() - startedAt),
      estimatedInr: 0,
      ok: false,
    });
    return lines.map((line) => scoreLineDeterministic(line, answer));
  }
}

/** Legacy helper kept compatible with starter stubs. */
export async function scoreIdeasWithPrism(
  transcript: string,
  ideas: string[],
): Promise<boolean[]> {
  const syntheticLines: BookLine[] = ideas.map((text, idx) => ({
    id: `idea-${idx}`,
    ordinal: idx,
    chapter: 'Summary',
    text,
    lang: 'en',
  }));
  const scores = await scoreLinesWithPrism(transcript, syntheticLines);
  return scores.map((s) => s.prob >= PRISM_THRESHOLDS.ink && Boolean(s.evidence));
}
