/**
 * Shared Sarvam API client configuration, error taxonomy, credits circuit breaker,
 * and request_id usage ledger (keys read from server env only, never logged).
 */
export const SARVAM_API_BASE = 'https://api.sarvam.ai';

export type SarvamErrorCode =
  | 'AUTH_FAILED'
  | 'CREDITS_EXHAUSTED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'NO_KEY';

export class SarvamApiError extends Error {
  readonly code: SarvamErrorCode;
  readonly status: number;
  readonly retryAfterMs?: number;
  readonly requestId?: string;

  constructor(
    code: SarvamErrorCode,
    status: number,
    message: string,
    extra: { retryAfterMs?: number; requestId?: string } = {},
  ) {
    super(message);
    this.name = 'SarvamApiError';
    this.code = code;
    this.status = status;
    this.retryAfterMs = extra.retryAfterMs;
    this.requestId = extra.requestId;
  }
}

export interface UsageLedgerEntry {
  product: 'prism' | 'embeddings' | 'bulbul' | 'saaras' | 'docai' | 'mayura' | 'sarvam-105b';
  model: string;
  requestId?: string;
  inputTokens?: number;
  outputTokens?: number;
  chars?: number;
  audioSeconds?: number;
  latencyMs: number;
  estimatedInr: number;
  ok: boolean;
  ts: string;
}

const CREDITS_BREAKER_MS = 10 * 60 * 1000;
let creditsBreakerUntilMs = 0;
const usageLedger: UsageLedgerEntry[] = [];

export const SARVAM_RATES_INR = Object.freeze({
  prismInputPer1M: 4,
  llm105bInputPer1M: 10,
  llm105bOutputPer1M: 25,
  ttsPerChar: 0.002,
  sttPerSecond: 0.49 / 60,
  dictatePerSecond: 0.5 / 60,
  embeddingsInputPer1M: 2,
  docAiPerPage: 0.5,
});

export function recordUsage(entry: Omit<UsageLedgerEntry, 'ts'>): void {
  usageLedger.push({ ...entry, ts: new Date().toISOString() });
  if (usageLedger.length > 2000) usageLedger.shift();
}

export function getUsageLedger(): UsageLedgerEntry[] {
  return [...usageLedger];
}

export function getEstimatedInrToday(): number {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const total = usageLedger
    .filter((e) => new Date(e.ts).getTime() >= dayAgo)
    .reduce((sum, e) => sum + e.estimatedInr, 0);
  return Math.round(total * 10000) / 10000;
}

const visitorSpendLedger = new Map<string, Array<{ ts: number; inr: number }>>();

export function getDailyCapInr(): number {
  const raw = Number(process.env.DAILY_CAP_INR ?? 600);
  return Number.isFinite(raw) && raw > 0 ? raw : 600;
}

export function getVisitorCapInr(): number {
  const raw = Number(process.env.VISITOR_CAP_INR ?? 40);
  return Number.isFinite(raw) && raw > 0 ? raw : 40;
}

export function recordVisitorSpend(visitorId: string | undefined, inr: number): void {
  if (!visitorId || inr <= 0) return;
  const now = Date.now();
  const list = visitorSpendLedger.get(visitorId) ?? [];
  list.push({ ts: now, inr });
  const dayAgo = now - 24 * 60 * 60 * 1000;
  visitorSpendLedger.set(
    visitorId,
    list.filter((e) => e.ts >= dayAgo),
  );
}

export function getVisitorInrToday(visitorId: string | undefined): number {
  if (!visitorId) return 0;
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const list = visitorSpendLedger.get(visitorId) ?? [];
  const total = list.filter((e) => e.ts >= dayAgo).reduce((sum, e) => sum + e.inr, 0);
  return Math.round(total * 10000) / 10000;
}

export function isBudgetExceeded(visitorId?: string): boolean {
  if (getEstimatedInrToday() >= getDailyCapInr()) return true;
  if (visitorId && getVisitorInrToday(visitorId) >= getVisitorCapInr()) return true;
  return false;
}

export function getSpendByProductToday(): Record<string, number> {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const totals: Record<string, number> = {};
  for (const e of usageLedger) {
    if (new Date(e.ts).getTime() < dayAgo) continue;
    totals[e.product] = Math.round(((totals[e.product] ?? 0) + e.estimatedInr) * 10000) / 10000;
  }
  return totals;
}

export function isCreditsBreakerOpen(): boolean {
  return Date.now() < creditsBreakerUntilMs;
}

export function tripCreditsBreaker(): void {
  creditsBreakerUntilMs = Date.now() + CREDITS_BREAKER_MS;
}

export function resetCreditsBreaker(): void {
  creditsBreakerUntilMs = 0;
}

export function getSarvamApiKey(): string {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    throw new SarvamApiError('NO_KEY', 503, 'SARVAM_API_KEY is not set');
  }
  return key;
}

export function classifySarvamHttpError(
  status: number,
  bodyText: string,
  headers?: Headers,
): SarvamApiError {
  const requestId = headers?.get('x-request-id') ?? headers?.get('request-id') ?? undefined;
  const retryAfterRaw = headers?.get('retry-after');
  const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
  const retryAfterMs = Number.isFinite(retryAfterSec) ? Math.max(0, retryAfterSec * 1000) : undefined;

  if (status === 402) {
    tripCreditsBreaker();
    return new SarvamApiError('CREDITS_EXHAUSTED', 402, `Sarvam credits exhausted (402)`, { requestId });
  }
  if (status === 401 || status === 403) {
    return new SarvamApiError('AUTH_FAILED', status, `Sarvam authentication failed (${status})`, { requestId });
  }
  if (status === 429) {
    return new SarvamApiError('RATE_LIMITED', 429, `Sarvam rate limit hit (429)`, { retryAfterMs, requestId });
  }
  return new SarvamApiError(
    'UPSTREAM_ERROR',
    status,
    `Sarvam API error (${status}): ${bodyText.slice(0, 180)}`,
    { requestId },
  );
}
