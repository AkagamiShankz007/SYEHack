import assert from 'node:assert/strict';
import test from 'node:test';
import { applyNumberQuoteLock, detectNumberOrQuoteDrift, extractNumbers } from '../server/src/core/numberLock.ts';
import { findMishearingCandidates } from '../server/src/core/mishearing.ts';
import type { MarkResult } from '../packages/contracts/index.ts';

const baseInk: MarkResult = {
  lineId: 'l1',
  prob: 0.94,
  label: 'ink',
  state: 'ink',
  evidence: "India's first passenger train ran on 16 April 1853 between Bori Bunder and Thane.",
  latencyMs: 100,
};

test('W3: extractNumbers normalizes ASCII digits, Indic digits, and English number words', () => {
  assert.deepEqual(extractNumbers('1853 and 34 km'), ['1853', '34']);
  assert.ok(extractNumbers('१८५३').includes('1853'), 'Devanagari digits must normalize');
  assert.ok(extractNumbers('೧೮೫೩').includes('1853'), 'Kannada digits must normalize');
  assert.ok(extractNumbers('thirty-four kilometres').includes('34'), 'English hyphenated word must normalize');
});

test('W3: number/quote lock catches wrong year, extra number, and fabricated quote', () => {
  const src = "India's first passenger train ran on 16 April 1853 between Bori Bunder and Thane.";
  const wrongYear = applyNumberQuoteLock(src, 'The train ran on 16 April 1854 from Bombay to Thane.', baseInk);
  assert.equal(wrongYear.result.label, 'amber');
  assert.ok(wrongYear.result.prob <= 0.49);
  assert.equal(wrongYear.drift.lock?.kind, 'number');
  assert.equal(wrongYear.drift.lock?.said, '1854');
  assert.equal(wrongYear.drift.lock?.text, '1853');

  const ok = applyNumberQuoteLock(src, 'On 16 April 1853 the first passenger train ran between Bori Bunder and Thane.', baseInk);
  assert.equal(ok.result.label, 'ink');
  assert.equal(ok.drift.hasDrift, false);

  const fabQuote = detectNumberOrQuoteDrift(
    'The train arrived in Thane.',
    'The captain shouted "we are completely lost forever".',
  );
  assert.equal(fabQuote.quoteDrift, true);
  assert.equal(fabQuote.lock?.kind, 'quote');
});

test('W3: mishearing triage flags near-miss Indian/story names without auto-changing verdicts', () => {
  const lines = [
    { id: 'L1', text: 'In a part of a forest lived a lion named Fierceheart who hunted without mercy.' },
    { id: 'L2', text: 'The creatures agreed to send one animal each day.' },
  ];
  const candidates = findMishearingCandidates(lines, 'There was a lion named Fearheart in the forest.', new Set(['L1']));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].lineId, 'L1');
  assert.equal(candidates[0].token, 'Fierceheart');
  assert.equal(candidates[0].heard, 'Fearheart');
});
