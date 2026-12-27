/**
 * Review schedule:
 * - First two returns use a fixed rule (tomorrow, then within 7 days).
 * - Subsequent reviews follow deterministic expanding FSRS-aligned intervals (no AI cost).
 */
export function scheduleNextReview(reviewCount: number, now = new Date()): Date {
  const next = new Date(now);
  if (reviewCount <= 0) {
    next.setDate(next.getDate() + 1);
    return next;
  }
  if (reviewCount === 1) {
    next.setDate(next.getDate() + 7);
    return next;
  }
  // Expanding stability curve capped at 180 days: 14, 28, 56, 112, 180...
  const intervalDays = Math.min(180, Math.round(14 * Math.pow(2, reviewCount - 2)));
  next.setDate(next.getDate() + intervalDays);
  return next;
}
