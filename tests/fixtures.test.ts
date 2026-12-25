import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  FIXTURE_BOOK_ID,
  FIXTURE_HABIT_STATE,
  FIXTURE_HINTS,
  FIXTURE_LINES,
  FIXTURE_MARKS,
  FIXTURE_SESSION_EVENTS,
  FIXTURE_WORD_TIMINGS,
} from '../packages/fixtures/index.ts';

test('fixture pack provides 40 lines with exact sha256(bookId + ordinal + text) IDs', () => {
  assert.equal(FIXTURE_LINES.length, 40);
  for (let i = 0; i < FIXTURE_LINES.length; i++) {
    const line = FIXTURE_LINES[i];
    assert.equal(line.ordinal, i + 1);
    const expectedId = createHash('sha256')
      .update(`${FIXTURE_BOOK_ID}${line.ordinal}${line.text}`)
      .digest('hex');
    assert.equal(line.id, expectedId);
    assert.ok(line.text.length > 0);
  }
});

test('fixture marks cover all 40 lines with valid probabilities and evidence', () => {
  assert.equal(FIXTURE_MARKS.length, 40);
  for (const mark of FIXTURE_MARKS) {
    assert.ok(mark.prob >= 0 && mark.prob <= 1);
    assert.ok(['ink', 'amber', 'null'].includes(mark.label));
    if (mark.label !== 'null') {
      assert.ok(typeof mark.evidence === 'string' && mark.evidence.length > 0);
    }
  }
});

test('fixture hints, habit state, timings, and session events satisfy contracts', () => {
  assert.ok(FIXTURE_WORD_TIMINGS.length > 0);
  assert.ok(FIXTURE_HINTS.length >= 2);
  for (const hint of FIXTURE_HINTS) {
    assert.ok(hint.auxiliaryModel.length > 0);
  }
  assert.equal(typeof FIXTURE_HABIT_STATE.streakDays, 'number');
  assert.equal(typeof FIXTURE_HABIT_STATE.dueLines, 'number');
  assert.ok(FIXTURE_SESSION_EVENTS.some((e) => e.t === 'ink'));
  assert.ok(FIXTURE_SESSION_EVENTS.some((e) => e.t === 'hint'));
});
