import { createHash } from 'node:crypto';
import { SEMANTIC_CONFIG } from '../core/semanticConfig.ts';
import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isBudgetExceeded,
  isCreditsBreakerOpen,
  recordUsage,
  recordVisitorSpend,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';

export type EmbedKind = 'document' | 'query';

const embedCache = new Map<string, Float32Array>();
let cacheHits = 0;
let cacheMisses = 0;

function cacheKey(kind: EmbedKind, text: string): string {
  return createHash('sha256').update(`${kind}\n${text}`).digest('hex');
}

function getCached(key: string): number[] | undefined {
  const hit = embedCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  embedCache.delete(key);
  embedCache.set(key, hit);
  cacheHits += 1;
  return Array.from(hit);
}

function setCached(key: string, unitVec: Float32Array): void {
  if (embedCache.has(key)) embedCache.delete(key);
  embedCache.set(key, unitVec);
  while (embedCache.size > SEMANTIC_CONFIG.embedCacheMaxEntries) {
    const oldest = embedCache.keys().next().value;
    if (oldest === undefined) break;
    embedCache.delete(oldest);
  }
}

export function getSemanticCacheStats(): { entries: number; maxEntries: number; hits: number; misses: number } {
  return {
    entries: embedCache.size,
    maxEntries: SEMANTIC_CONFIG.embedCacheMaxEntries,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

export function clearSemanticCache(): void {
  embedCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

/** Normalize a vector to unit length (Float32Array). */
export function toUnit(vec: ArrayLike<number>): Float32Array {
  const out = new Float32Array(vec.length);
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = Number(vec[i]) || 0;
    out[i] = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < out.length; i += 1) {
      out[i] /= norm;
    }
  }
  return out;
}

/** Cosine similarity on vectors (normalizes defensively if needed via dot product). */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let normASq = 0;
  let normBSq = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normASq += av * av;
    normBSq += bv * bv;
  }
  if (normASq === 0 || normBSq === 0) return 0;
  // Fast path when already unit-normalized
  if (Math.abs(normASq - 1) < 1e-3 && Math.abs(normBSq - 1) < 1e-3) return dot;
  return dot / Math.sqrt(normASq * normBSq);
}

/** Legacy export kept compatible with existing callers/smoke scripts. */
export function cosineDot(a: number[], b: number[]): number {
  return cosine(a, b);
}

/**
 * Sarvam Token Factory Embeddings (`embeddinggemma-2`, 768-d unit vectors).
 * Batches requests (<= 64 texts), caches unit vectors in memory by sha256(kind + "\n" + text),
 * records spend under product: 'embeddings', and enforces DAILY_CAP_INR / VISITOR_CAP_INR.
 */
export async function embedTexts(
  inputs: string[],
  kind: EmbedKind,
  options: { fetchImpl?: typeof fetch; visitorId?: string } = {},
): Promise<{ vectors: number[][]; requestId?: string }> {
  if (inputs.length === 0) return { vectors: [] };
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  if (isBudgetExceeded(options.visitorId)) {
    throw new SarvamApiError('RATE_LIMITED', 503, 'Daily or visitor budget cap reached');
  }

  const results: Array<number[] | undefined> = new Array(inputs.length);
  const missingIndices: number[] = [];
  const missingTexts: string[] = [];

  for (let i = 0; i < inputs.length; i += 1) {
    const key = cacheKey(kind, inputs[i]);
    const cached = getCached(key);
    if (cached) {
      results[i] = cached;
    } else {
      cacheMisses += 1;
      missingIndices.push(i);
      missingTexts.push(inputs[i]);
    }
  }

  if (missingTexts.length === 0) {
    return { vectors: results as number[][] };
  }

  const apiKey = getSarvamApiKey();
  const fetchFn = options.fetchImpl ?? fetch;
  let lastRequestId: string | undefined;

  for (let start = 0; start < missingTexts.length; start += SEMANTIC_CONFIG.embedBatchSize) {
    const slice = missingTexts.slice(start, start + SEMANTIC_CONFIG.embedBatchSize);
    const formatted = slice.map((text) =>
      kind === 'document' ? `title: none | text: ${text}` : `task: search result | query: ${text}`,
    );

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
      const err = classifySarvamHttpError(res.status, errText, res.headers);
      recordUsage({
        product: 'embeddings',
        model: 'embeddinggemma-2',
        requestId: err.requestId,
        latencyMs: Math.round(performance.now() - startedAt),
        estimatedInr: 0,
        ok: false,
      });
      throw err;
    }

    const data = (await res.json()) as {
      request_id?: string;
      data?: Array<{ embedding: number[] }>;
      usage?: { prompt_tokens?: number };
    };
    lastRequestId = data.request_id ?? lastRequestId;

    const inTokens = data.usage?.prompt_tokens ?? 0;
    const cost = (inTokens / 1_000_000) * SARVAM_RATES_INR.embeddingsInputPer1M;
    recordUsage({
      product: 'embeddings',
      model: 'embeddinggemma-2',
      requestId: data.request_id,
      inputTokens: inTokens,
      latencyMs: Math.round(performance.now() - startedAt),
      estimatedInr: cost,
      ok: true,
    });
    recordVisitorSpend(options.visitorId, cost);

    const embeddings = data.data ?? [];
    for (let j = 0; j < slice.length; j += 1) {
      const raw = embeddings[j]?.embedding ?? [];
      const unit = toUnit(raw);
      const key = cacheKey(kind, slice[j]);
      setCached(key, unit);
      results[missingIndices[start + j]] = Array.from(unit);
    }
  }

  return {
    vectors: results.map((v) => v ?? []),
    requestId: lastRequestId,
  };
}
