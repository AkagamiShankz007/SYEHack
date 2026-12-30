import type { BookLine } from '../../../packages/contracts/index.ts';
import { normalizeProb, PRISM_THRESHOLDS } from '../core/thresholds.ts';
import {
  classifySarvamHttpError,
  isBudgetExceeded,
  isCreditsBreakerOpen,
  recordUsage,
  recordVisitorSpend,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
} from './client.ts';
import type { UnavailableReason } from './judge.ts';

export interface PrismQuestion {
  type: 'noul';
  instructions: string;
  criteria: { true: string; false: string };
}

export interface PrismLineScore {
  lineId: string;
  prob: number;
  requestId?: string;
}

export interface PrismBatchResponse {
  available: boolean;
  reason?: UnavailableReason;
  scores: Map<string, PrismLineScore>;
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

interface SystemOneResponse {
  model?: string;
  request_id?: string;
  answers?: Record<string, { noul?: number }>;
  usage?: { input_tokens?: number };
}

/**
 * Call Sarvam Prism via POST /v2/systemone (one request per retell, short keys L0..Ln).
 * Retries once on 429/5xx honouring Retry-After; never retries 402.
 * NEVER falls back to a lexical scorer. Returns available: false when Prism cannot answer.
 */
export async function scoreLinesWithPrism(
  answer: string,
  lines: BookLine[],
  options: { timeoutMs?: number; fetchImpl?: typeof fetch; visitorId?: string } = {},
): Promise<PrismBatchResponse> {
  const scores = new Map<string, PrismLineScore>();
  if (lines.length === 0) return { available: true, scores };
  if (isCreditsBreakerOpen()) return { available: false, reason: 'credits', scores };
  if (isBudgetExceeded(options.visitorId)) return { available: false, reason: 'budget', scores };

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return { available: false, reason: 'no_key', scores };

  const timeoutMs = options.timeoutMs ?? 15_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const questions: Record<string, PrismQuestion> = {};
  lines.forEach((line, idx) => {
    questions[`L${idx}`] = buildPrismQuestion(line);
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
      return {
        available: false,
        reason: response.status === 402 ? 'credits' : 'upstream',
        scores,
      };
    }

    const payload = (await response.json()) as SystemOneResponse;
    const requestId =
      payload.request_id ??
      response.headers.get('x-request-id') ??
      response.headers.get('request-id') ??
      undefined;
    const inputTokens = payload.usage?.input_tokens ?? 0;
    const cost = (inputTokens / 1_000_000) * SARVAM_RATES_INR.prismInputPer1M;

    recordUsage({
      product: 'prism',
      model: 'sarvam-prism',
      requestId,
      inputTokens,
      latencyMs: Math.round(performance.now() - startedAt),
      estimatedInr: cost,
      ok: true,
    });
    recordVisitorSpend(options.visitorId, cost);

    const answers = payload.answers ?? {};
    lines.forEach((line, idx) => {
      const prob = answers[`L${idx}`]?.noul;
      if (typeof prob === 'number' && Number.isFinite(prob)) {
        scores.set(line.id, {
          lineId: line.id,
          prob: normalizeProb(prob),
          requestId,
        });
      }
    });

    return {
      available: scores.size > 0,
      ...(scores.size === 0 ? { reason: 'upstream' as const } : {}),
      scores,
      requestId,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    recordUsage({
      product: 'prism',
      model: 'sarvam-prism',
      latencyMs: Math.round(performance.now() - startedAt),
      estimatedInr: 0,
      ok: false,
    });
    return {
      available: false,
      reason: isTimeout ? 'timeout' : 'upstream',
      scores,
    };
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
  const res = await scoreLinesWithPrism(transcript, syntheticLines);
  if (!res.available) return ideas.map(() => false);
  return syntheticLines.map((l) => (res.scores.get(l.id)?.prob ?? 0) >= PRISM_THRESHOLDS.ink);
}
