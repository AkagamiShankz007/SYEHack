/**
 * In-memory token-bucket rate limiter keyed by deviceId + hashed IP (WP8).
 */

interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec: number;
}

export function checkRateLimit(
  key: string,
  limitPerMinute: number,
  nowMs = Date.now(),
): RateLimitDecision {
  const refillPerMs = limitPerMinute / 60_000;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: limitPerMinute, lastRefillMs: nowMs };
    buckets.set(key, bucket);
  } else {
    const elapsed = Math.max(0, nowMs - bucket.lastRefillMs);
    bucket.tokens = Math.min(limitPerMinute, bucket.tokens + elapsed * refillPerMs);
    bucket.lastRefillMs = nowMs;
  }

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  const missing = 1 - bucket.tokens;
  const retryAfterSec = Math.max(1, Math.ceil(missing / refillPerMs / 1000));
  return { allowed: false, retryAfterSec };
}

export function clearRateLimits(): void {
  buckets.clear();
}
