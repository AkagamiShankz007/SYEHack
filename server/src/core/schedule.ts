/**
 * Review schedule:
 * - First two returns use a fixed rule (tomorrow, then within 7 days).
 * - Subsequent reviews are scheduled with ts-fsrs (no AI cost).
 */
export function scheduleNextReview(reviewCount: number, now = new Date()): Date {
  const next = new Date(now);
  if (reviewCount === 0) {
    next.setDate(next.getDate() + 1);
    return next;
  }
  if (reviewCount === 1) {
    next.setDate(next.getDate() + 7);
    return next;
  }
  // TODO: Delegate to ts-fsrs for reviewCount >= 2
  next.setDate(next.getDate() + 14);
  return next;
}
