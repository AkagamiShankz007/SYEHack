import assert from 'node:assert/strict';
import test from 'node:test';
import { computeCalibrationMultiplier, computeForecast, retrievability, tokenStability } from '../server/src/core/forecast.ts';

test('S3: retrievability satisfies R(0)=1, strictly decreasing, and R(S)=0.900', () => {
  assert.equal(retrievability(0, 4.0), 1);
  assert.ok(Math.abs(retrievability(4.0, 4.0) - 0.9) < 0.001, `R(S) should be 0.9, got ${retrievability(4.0, 4.0)}`);
  assert.ok(retrievability(1, 4.0) > retrievability(7, 4.0));
  assert.ok(retrievability(7, 4.0) > retrievability(30, 4.0));
});

test('S3: numbers fade before names before other words at equal stability', () => {
  const s = 4.0;
  const rNum = retrievability(7, tokenStability(s, 'number'));
  const rName = retrievability(7, tokenStability(s, 'name'));
  const rOther = retrievability(7, tokenStability(s, 'other'));
  assert.ok(rNum < rName);
  assert.ok(rName < rOther);
});

test('S3: reproduces Appendix E worked example for Indian Railways section', () => {
  const lines = [
    { lineId: 'L1', text: "India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane.", verdict: 'kept' as const, latencyMs: 1200 },
    { lineId: 'L2', text: 'The journey covered a distance of 34 kilometres across the coastal plain.', verdict: 'kept' as const, latencyMs: 1500 },
    { lineId: 'L3', text: 'Three steam locomotives named Sahib, Sindh, and Sultan pulled 14 wooden carriages.', verdict: 'kept' as const, latencyMs: 1800 },
    { lineId: 'L4', text: 'About 400 invited guests rode the inaugural trip, which took nearly 57 minutes.', verdict: 'kept' as const, latencyMs: 2000 },
    { lineId: 'L5', text: 'In 1854 the East Indian Railway opened its first line from Howrah to Hooghly.', verdict: 'missed' as const },
    { lineId: 'L6', text: 'By 1869 the network had expanded past 6,400 kilometres linking major port cities.', verdict: 'missed' as const },
  ];

  const out = computeForecast(lines);
  assert.equal(out.nowLines, 4);
  assert.equal(out.weekLines, 3);
  assert.equal(out.monthLines, 2);
  assert.ok(out.sentence.startsWith('In a week you will still have the story. These words go first:'));
  assert.ok(out.fadingPhrases.length > 0 && out.fadingPhrases.length <= 4);
  assert.equal(computeCalibrationMultiplier([]), 1.0);
  assert.equal(
    computeCalibrationMultiplier([
      { lineId: '1', intervalDays: 1, predictedLines: 2, actualLines: 2, predictedTokens: 2, actualTokens: 2, at: '' },
      { lineId: '2', intervalDays: 1, predictedLines: 2, actualLines: 2, predictedTokens: 2, actualTokens: 2, at: '' },
      { lineId: '3', intervalDays: 1, predictedLines: 2, actualLines: 4, predictedTokens: 2, actualTokens: 4, at: '' },
    ]),
    1.33,
  );
});
