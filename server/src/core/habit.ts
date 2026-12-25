import type { HabitState } from '../../../packages/contracts/index.ts';

const XP_PER_LEVEL = 100;
const XP_PER_CLAIM = 25;

export function createInitialHabitState(dueLines = 0): HabitState {
  return {
    streakDays: 0,
    xp: 0,
    level: 1,
    hearts: 5,
    lastReadAt: null,
    dueLines,
  };
}

function sameUtcDay(aIso: string, bIso: string): boolean {
  return aIso.slice(0, 10) === bIso.slice(0, 10);
}

/**
 * Pure habit-claim transition:
 * - Increments streakDays at most once per UTC calendar day (no fake double-counting).
 * - Awards XP and computes level = floor(xp / 100) + 1.
 */
export function applyHabitClaim(
  current: HabitState,
  claimedAtIso = new Date().toISOString(),
  dueLines = current.dueLines,
): HabitState {
  const alreadyClaimedToday =
    current.lastReadAt !== null && sameUtcDay(current.lastReadAt, claimedAtIso);

  const xp = current.xp + XP_PER_CLAIM;
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const streakDays = alreadyClaimedToday ? current.streakDays : current.streakDays + 1;

  return {
    ...current,
    streakDays,
    xp,
    level,
    lastReadAt: claimedAtIso,
    dueLines,
  };
}
