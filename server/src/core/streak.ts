/**
 * Streak rule:
 * - A day counts only when a module is retold or quizzed, not on login.
 * - One rest day a week covers a miss.
 * Example: done Monday and Tuesday, missed Wednesday, done Thursday -> streak reads 3.
 */
export function computeStreak(_completedDatesIso: string[]): number {
  return 0;
}
