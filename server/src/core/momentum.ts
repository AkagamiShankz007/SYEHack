export interface BookMomentumProjection {
  bookId: string;
  dueLinesToday: number;
  projectedForgettingDate: string;
  retentionLabel: string;
  source: 'fsrs-feed' | 'baseline-rule';
}

/**
 * F34: Momentum engine — projects per-book forgetting dates from FSRS due counts
 * and review intervals. Never invents unmeasured memory claims.
 */
export function projectBookMomentum(
  bookId: string,
  dueLinesToday: number,
  nextReviewDays = 1,
  now = new Date(),
): BookMomentumProjection {
  const safeDays = Math.max(0, Math.floor(nextReviewDays));
  const target = new Date(now);
  target.setUTCDate(target.getUTCDate() + safeDays);

  const retentionLabel =
    dueLinesToday === 0
      ? 'No lines due today'
      : `${dueLinesToday} line${dueLinesToday === 1 ? '' : 's'} due before ${target.toISOString().slice(0, 10)}`;

  return {
    bookId,
    dueLinesToday,
    projectedForgettingDate: target.toISOString(),
    retentionLabel,
    source: 'baseline-rule',
  };
}
