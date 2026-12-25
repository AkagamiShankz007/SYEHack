import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkIntoModules } from '../server/src/core/chunk.ts';
import { applyHabitClaim, createInitialHabitState } from '../server/src/core/habit.ts';
import { scheduleNextReview } from '../server/src/core/schedule.ts';
import { verifyQuotes } from '../server/src/core/verifyQuotes.ts';

test('applyHabitClaim awards XP, levels up at 100 XP, and avoids same-day double streak', () => {
  const init = createInitialHabitState(4);
  assert.equal(init.streakDays, 0);
  assert.equal(init.level, 1);

  const day1First = applyHabitClaim(init, '2026-12-25T10:00:00.000Z');
  assert.equal(day1First.streakDays, 1);
  assert.equal(day1First.xp, 25);

  const day1Second = applyHabitClaim(day1First, '2026-12-25T18:00:00.000Z');
  assert.equal(day1Second.streakDays, 1);
  assert.equal(day1Second.xp, 50);

  const day2 = applyHabitClaim(day1Second, '2026-12-26T09:00:00.000Z');
  assert.equal(day2.streakDays, 2);
  assert.equal(day2.xp, 75);

  const day3 = applyHabitClaim(day2, '2026-12-27T09:00:00.000Z');
  assert.equal(day3.xp, 100);
  assert.equal(day3.level, 2);
});

test('chunkIntoModules splits 500 words into 200-300 word modules', () => {
  const words = Array.from({ length: 500 }, (_, i) => `word${i}`).join(' ');
  const modules = chunkIntoModules(words, 200, 300);
  assert.equal(modules.length, 2);
  assert.equal(modules[0].split(/\s+/).length, 300);
  assert.equal(modules[1].split(/\s+/).length, 200);
});

test('scheduleNextReview uses fixed +1d and +7d for first two returns', () => {
  const base = new Date('2026-12-25T00:00:00.000Z');
  assert.equal(scheduleNextReview(0, base).toISOString(), '2026-12-26T00:00:00.000Z');
  assert.equal(scheduleNextReview(1, base).toISOString(), '2027-01-01T00:00:00.000Z');
});

test('verifyQuotes grounds exact quotes and rejects fabricated ones', () => {
  const source = 'The old bookseller rang the brass bell beside his ledger.';
  assert.deepEqual(verifyQuotes(source, ['brass bell', 'silver trumpet']), [true, false]);
});
