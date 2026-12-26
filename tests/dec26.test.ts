import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { buildEpisodePlan, buildSpoilerSafeRecap } from '../server/src/core/episodes.ts';
import { applyStreakRepair, createInitialHabitState } from '../server/src/core/habit.ts';
import { projectBookMomentum } from '../server/src/core/momentum.ts';

test('F31 buildEpisodePlan builds chapter strip, cliffhanger cutoff, and 6h resume', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');
  const plan = buildEpisodePlan(FIXTURE_BOOK_ID, FIXTURE_LINES, 1, 1, now);

  assert.equal(plan.chapters.length, 2);
  assert.equal(plan.currentChapter, 1);
  assert.equal(plan.cliffhangerAt, 20);
  assert.equal(plan.resumeLabel, 'Come back in 6 h');
  assert.equal(plan.resumeAt, '2026-12-26T18:00:00.000Z');
  assert.ok(plan.tomorrowTeaser.includes('Chapter 2'));
});

test('F32 buildSpoilerSafeRecap never leaks lines beyond upToOrdinal', () => {
  const recap = buildSpoilerSafeRecap(FIXTURE_BOOK_ID, FIXTURE_LINES, 20);
  assert.equal(recap.upToOrdinal, 20);
  assert.ok(recap.script.includes(FIXTURE_LINES[0].text));
  assert.ok(recap.script.includes(FIXTURE_LINES[19].text));
  assert.ok(!recap.script.includes(FIXTURE_LINES[20].text));
});

test('F33 applyStreakRepair enforces >= 90s micro-sprint before repairing streak', () => {
  const init = createInitialHabitState(4);
  assert.throws(() => applyStreakRepair(init, 45), /at least 90s/);

  const repaired = applyStreakRepair(init, 90, '2026-12-26T14:00:00.000Z');
  assert.equal(repaired.streakDays, 1);
  assert.equal(repaired.xp, 15);
});

test('F34 projectBookMomentum computes forgetting-date projection from due lines', () => {
  const now = new Date('2026-12-26T00:00:00.000Z');
  const proj = projectBookMomentum(FIXTURE_BOOK_ID, 6, 2, now);
  assert.equal(proj.dueLinesToday, 6);
  assert.equal(proj.projectedForgettingDate, '2026-12-28T00:00:00.000Z');
  assert.ok(proj.retentionLabel.includes('6 lines due before 2026-12-28'));
});
