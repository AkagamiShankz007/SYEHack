import assert from 'node:assert/strict';
import test from 'node:test';
import { IntakeError } from '../server/src/core/intake.ts';
import { KINDLE_EDGE_CORPUS, parseKindleClippings } from '../server/src/core/kindle.ts';

test('F6 Kindle parser handles 12/14/24/29/36/48-line export variants', () => {
  const variants = [
    { raw: KINDLE_EDGE_CORPUS.variant12Lines, lines: 12 },
    { raw: KINDLE_EDGE_CORPUS.variant14Lines, lines: 14 },
    { raw: KINDLE_EDGE_CORPUS.variant24Lines, lines: 24 },
    { raw: KINDLE_EDGE_CORPUS.variant29Lines, lines: 29 },
    { raw: KINDLE_EDGE_CORPUS.variant36Lines, lines: 36 },
    { raw: KINDLE_EDGE_CORPUS.variant48Lines, lines: 48 },
  ];

  for (const v of variants) {
    assert.equal(v.raw.split('\n').length, v.lines);
    const parsed = parseKindleClippings(v.raw);
    assert.equal(parsed.clipCount, Math.floor(v.lines / 5));
    assert.ok(parsed.text.includes('Passage number 1'));
  }
});

test('F6 Kindle parser deduplicates duplicate-session highlights and skips bookmarks', () => {
  const parsed = parseKindleClippings(KINDLE_EDGE_CORPUS.duplicateSession);
  assert.equal(parsed.clipCount, 2);
  assert.equal(parsed.droppedDuplicates, 1);
  assert.equal(parsed.droppedEmptyOrBookmarks, 1);
  assert.equal(parsed.clippings[0].kind, 'highlight');
  assert.equal(parsed.clippings[1].kind, 'note');
});

test('F6 Kindle parser handles Arabic/RTL exports with BOM, bidi marks, and duplicates', () => {
  const parsed = parseKindleClippings(KINDLE_EDGE_CORPUS.arabicExport);
  assert.equal(parsed.clipCount, 2);
  assert.equal(parsed.droppedDuplicates, 1);
  assert.equal(parsed.droppedEmptyOrBookmarks, 1);
  assert.equal(parsed.clippings[0].isRtl, true);
  assert.ok(!parsed.title.includes('\uFEFF'));
  assert.ok(!parsed.title.includes('\u200f'));
});

test('F6 Kindle parser rejects files with no clipping separators or only bookmarks', () => {
  assert.throws(() => parseKindleClippings('random text'), IntakeError);
  assert.throws(
    () =>
      parseKindleClippings(
        'Book\n- Your Bookmark on page 4 | Added\n\n\n==========',
      ),
    (err: unknown) => err instanceof IntakeError && err.code === 'EMPTY_CONTENT',
  );
});
