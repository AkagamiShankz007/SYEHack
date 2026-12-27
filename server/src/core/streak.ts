/**
 * Real streak calculation (IST day boundary, one rest day per 7-day window).
 * - A day counts only when a module is retold or quizzed.
 * - One missed day within a week is covered by the rest day.
 */
function toIstDateKey(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // Convert to Asia/Kolkata (+05:30)
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function dayNumber(dateKey: string): number {
  return Math.floor(new Date(`${dateKey}T00:00:00.000Z`).getTime() / 86_400_000);
}

export function computeStreak(completedDatesIso: string[], referenceIso?: string): number {
  const uniqueDays = [...new Set(completedDatesIso.map(toIstDateKey).filter((d): d is string => Boolean(d)))].sort();
  if (uniqueDays.length === 0) return 0;

  const refKey = referenceIso ? toIstDateKey(referenceIso) : null;
  const nums = uniqueDays.map(dayNumber).reverse(); // descending

  // If reference date is provided and more than 2 days elapsed since last completion, streak is 0.
  if (refKey && dayNumber(refKey) - nums[0] > 2) return 0;

  let streak = 1;
  let restUsedInWindow = false;
  let windowCount = 1;

  for (let i = 1; i < nums.length; i += 1) {
    const gap = nums[i - 1] - nums[i];
    if (gap === 1) {
      streak += 1;
      windowCount += 1;
      if (windowCount >= 7) {
        restUsedInWindow = false;
        windowCount = 0;
      }
    } else if (gap === 2 && !restUsedInWindow) {
      // One rest day covers a single missed day per week.
      streak += 1;
      restUsedInWindow = true;
      windowCount += 2;
      if (windowCount >= 7) {
        restUsedInWindow = false;
        windowCount = 0;
      }
    } else {
      break;
    }
  }

  return streak;
}
