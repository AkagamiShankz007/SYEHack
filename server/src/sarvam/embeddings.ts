import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';

/**
 * Sarvam Token Factory Embeddings (`embeddinggemma-2`, 768-d unit vectors).
 * Required prefixes (§6.8):
 *   documents: "title: none | text: <line>"
 *   queries:   "task: search result | query: <retell>"
 */
export async function embedTexts(
  inputs: string[],
  kind: 'document' | 'query',
  options: { fetchImpl?: typeof fetch } = {},
): Promise<{ vectors: number[][]; requestId?: string }> {
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  const apiKey = getSarvamApiKey();
  const formatted = inputs.map((text) =>
    kind === 'document' ? `title: none | text: ${text}` : `task: search result | query: ${text}`,
  );

  const fetchFn = options.fetchImpl ?? fetch;
  const startedAt = performance.now();
  const res = await fetchFn(`${SARVAM_API_BASE}/v2/embeddings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-subscription-key': apiKey,
    },
    body: JSON.stringify({
      model: 'embeddinggemma-2',
      input: formatted,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw classifySarvamHttpError(res.status, errText, res.headers);
  }

  const data = (await res.json()) as {
    request_id?: string;
    data?: Array<{ embedding: number[] }>;
    usage?: { prompt_tokens?: number };
  };

  const inTokens = data.usage?.prompt_tokens ?? 0;
  recordUsage({
    product: 'prism',
    model: 'embeddinggemma-2',
    requestId: data.request_id,
    inputTokens: inTokens,
    latencyMs: Math.round(performance.now() - startedAt),
    estimatedInr: (inTokens / 1_000_000) * SARVAM_RATES_INR.embeddingsInputPer1M,
    ok: true,
  });

  return {
    vectors: (data.data ?? []).map((d) => d.embedding),
    requestId: data.request_id,
  };
}

export function cosineDot(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}
