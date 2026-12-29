import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTemplateLie, validateLie, verifyLieCorrection } from '../server/src/core/lie.ts';

const SECTION =
  "India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane. " +
  'The journey covered a distance of 34 kilometres across the coastal plain. ' +
  'Three steam locomotives named Sahib, Sindh, and Sultan pulled 14 wooden carriages.';

test('S2: validateLie accepts valid 1-error summary and rejects bad ones', () => {
  const good = {
    summary:
      "India's first passenger train ran on 16 April 1854 between Bori Bunder in Bombay and Thane. " +
      'The journey covered a distance of 34 kilometres across the coastal plain. ' +
      'Three steam locomotives named Sahib, Sindh, and Sultan pulled 14 wooden carriages.',
    error: { kind: 'number' as const, wrong: '1854', right: '1853' },
  };
  assert.deepEqual(validateLie(good, SECTION), { ok: true });

  const same = { ...good, error: { kind: 'number' as const, wrong: '1853', right: '1853' } };
  assert.equal(validateLie(same, SECTION).ok, false);

  const leaksRight = {
    summary:
      "India's first passenger train ran in 1854, not 1853. " +
      'The journey covered 34 kilometres. ' +
      'Three steam locomotives pulled 14 carriages.',
    error: { kind: 'number' as const, wrong: '1854', right: '1853' },
  };
  assert.equal(validateLie(leaksRight, SECTION).ok, false);
});

test('S2: buildTemplateLie generates deterministic fallback and verifyLieCorrection covers all outcomes', async () => {
  const lie = buildTemplateLie(SECTION);
  assert.ok(lie, 'template lie should be generated for railways section');
  assert.equal(lie.source, 'template');
  assert.equal(lie.error.kind, 'number');

  const caught = await verifyLieCorrection(SECTION, lie, `No, it was ${lie.error.right}.`);
  assert.equal(caught.outcome, 'caught');

  const giveUp = await verifyLieCorrection(SECTION, lie, '', true);
  assert.equal(giveUp.outcome, 'give_up');

  const unsupported = await verifyLieCorrection(SECTION, lie, 'Aliens arrived in purple rockets.');
  assert.equal(unsupported.outcome, 'unsupported');
});
