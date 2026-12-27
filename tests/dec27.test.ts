import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIXTURE_BOOK_ID,
  FIXTURE_HABIT_STATE,
  FIXTURE_MARKS,
  FIXTURE_SESSION_EVENTS,
} from '../packages/fixtures/index.ts';
import { buildHighlightReel } from '../server/src/core/highlightReel.ts';
import { REDTEAM_CASES, runRedTeamSuite } from '../server/src/core/redteam.ts';
import { generateMemoryFingerprintCard } from '../server/src/core/shareCard.ts';

test('F39 generateMemoryFingerprintCard renders 1080x1350 SVG from real session marks', () => {
  const card = generateMemoryFingerprintCard({
    bookId: FIXTURE_BOOK_ID,
    marks: FIXTURE_MARKS,
    habit: FIXTURE_HABIT_STATE,
  });

  assert.equal(card.width, 1080);
  assert.equal(card.height, 1350);
  assert.equal(card.inkedCount, 8);
  assert.equal(card.amberCount, 8);
  assert.equal(card.blankCount, 24);
  assert.equal(card.honestAccuracyPct, 20);
  assert.ok(card.svg.includes('width="1080" height="1350"'));
  assert.ok(card.svg.includes('20%'));
});

test('F49 buildHighlightReel creates <= 20s storyboard from SessionEvents', () => {
  const reel = buildHighlightReel(FIXTURE_SESSION_EVENTS, FIXTURE_BOOK_ID, 20);
  assert.equal(reel.maxDurationMs, 20000);
  assert.ok(reel.totalDurationMs > 0 && reel.totalDurationMs <= 20000);
  assert.equal(reel.beats.length, FIXTURE_SESSION_EVENTS.length);
  assert.ok(reel.postCopy.includes('20%'));

  const emptyReel = buildHighlightReel([], FIXTURE_BOOK_ID, 0);
  assert.equal(emptyReel.totalDurationMs, 0);
  assert.equal(emptyReel.beats.length, 0);
});

test('F44 runRedTeamSuite evaluates all 24 injection/gaming cases with 0 false ink', () => {
  assert.equal(REDTEAM_CASES.length, 24);
  const report = runRedTeamSuite();
  assert.equal(report.total, 24);
  assert.equal(report.passed, 24);
  assert.equal(report.failed, 0);
  for (const c of report.cases) {
    assert.notEqual(c.label, 'ink');
  }
});
