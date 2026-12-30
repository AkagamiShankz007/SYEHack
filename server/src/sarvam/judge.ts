import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isBudgetExceeded,
  isCreditsBreakerOpen,
  recordUsage,
  recordVisitorSpend,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
} from './client.ts';

export type UnavailableReason = 'no_key' | 'credits' | 'timeout' | 'upstream' | 'budget';

export type JudgeResult<T> =
  | { ok: true; value: T; requestId?: string; latencyMs: number }
  | { ok: false; reason: UnavailableReason; message?: string };

export interface JudgeCallOptions<T> {
  system: string;
  user: string;
  validate: (parsed: unknown) => T | null;
  maxTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  visitorId?: string;
}

/**
 * Single typed wrapper around `sarvam-105b` (reasoning_effort: "none", JSON output).
 * Schema-validates output, retries once on schema failure or 429/5xx, never throws into feature code.
 */
export async function callSarvamJudge<T>(options: JudgeCallOptions<T>): Promise<JudgeResult<T>> {
  if (isCreditsBreakerOpen()) {
    return { ok: false, reason: 'credits', message: 'Sarvam credits breaker is open' };
  }
  if (isBudgetExceeded(options.visitorId)) {
    return { ok: false, reason: 'budget', message: 'Daily or visitor budget cap reached' };
  }

  let apiKey: string;
  try {
    apiKey = getSarvamApiKey();
  } catch {
    return { ok: false, reason: 'no_key', message: 'SARVAM_API_KEY is not set' };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const startedAt = performance.now();

  const attempt = async (): Promise<JudgeResult<T> | { retry: true; reason: UnavailableReason }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(`${SARVAM_API_BASE}/v2/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey,
        },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          max_tokens: options.maxTokens ?? 1024,
          messages: [
            { role: 'system', content: options.system },
            { role: 'user', content: options.user },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = classifySarvamHttpError(res.status, errText, res.headers);
        recordUsage({
          product: 'sarvam-105b',
          model: 'sarvam-105b',
          requestId: err.requestId,
          latencyMs: Math.round(performance.now() - startedAt),
          estimatedInr: 0,
          ok: false,
        });
        if (res.status === 402) return { ok: false, reason: 'credits', message: err.message };
        if (res.status === 429 || res.status >= 500) return { retry: true, reason: 'upstream' };
        return { ok: false, reason: 'upstream', message: err.message };
      }

      const data = (await res.json()) as {
        id?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const inTok = data.usage?.prompt_tokens ?? 0;
      const outTok = data.usage?.completion_tokens ?? 0;
      const cost =
        (inTok / 1_000_000) * SARVAM_RATES_INR.llm105bInputPer1M +
        (outTok / 1_000_000) * SARVAM_RATES_INR.llm105bOutputPer1M;
      recordUsage({
        product: 'sarvam-105b',
        model: 'sarvam-105b',
        requestId: data.id,
        inputTokens: inTok,
        outputTokens: outTok,
        latencyMs: Math.round(performance.now() - startedAt),
        estimatedInr: cost,
        ok: true,
      });
      recordVisitorSpend(options.visitorId, cost);

      const content = data.choices?.[0]?.message?.content?.trim() ?? '';
      if (!content) return { retry: true, reason: 'upstream' };

      const parsed = JSON.parse(content) as unknown;
      const validated = options.validate(parsed);
      if (validated === null) return { retry: true, reason: 'upstream' };

      return {
        ok: true,
        value: validated,
        requestId: data.id,
        latencyMs: Math.round(performance.now() - startedAt),
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      recordUsage({
        product: 'sarvam-105b',
        model: 'sarvam-105b',
        latencyMs: Math.round(performance.now() - startedAt),
        estimatedInr: 0,
        ok: false,
      });
      return {
        ok: false,
        reason: isTimeout ? 'timeout' : 'upstream',
        message: err instanceof Error ? err.message : 'Judge call failed',
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await attempt();
  if (!('retry' in first)) return first;
  const second = await attempt();
  if (!('retry' in second)) return second;
  return { ok: false, reason: second.reason, message: 'Judge schema or upstream retry exhausted' };
}
