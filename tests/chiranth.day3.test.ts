import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import type { BookLine } from '../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { detectCrossChapterContradictions } from '../server/src/core/contradictions.ts';
import {
  computeHesitation,
  computeHesitFactor,
  countDueLines,
  scheduleLine,
  updateStability,
} from '../server/src/core/fsrs.ts';
import { applyNumberQuoteLock, detectNumberOrQuoteDrift } from '../server/src/core/numberLock.ts';
import {
  clearVisualHintState,
  extractConcreteEntity,
  getHintAuditLog,
  resolveVisualHint,
} from '../server/src/core/visualHint.ts';
import { handleContradictions } from '../server/src/routes/contradictions.ts';
import { clearFsrsStore, handleFsrsRefresh } from '../server/src/routes/fsrs.ts';
import { handleHint } from '../server/src/routes/hint.ts';

test('F17: acoustic hesitation factor and FSRS-7 stability match golden vectors deterministically', () => {
  assert.equal(computeHesitFactor(0), 1);
  assert.equal(computeHesitFactor(0.5), 0.775);
  assert.equal(computeHesitFactor(1), 0.55);
  assert.equal(computeHesitFactor(2), 0.55); // clamped

  assert.equal(updateStability(4, 0), 4);
  assert.equal(updateStability(4, 1), Math.round(4 * Math.pow(0.45, 0.5) * 1000) / 1000);

  const hesit = computeHesitation(
    [
      { word: 'The', startMs: 0, endMs: 200 },
      { word: 'um', startMs: 700, endMs: 900 }, // > 350 ms gap + filler
      { word: 'bell', startMs: 1000, endMs: 1200 },
    ],
    4,
  );
  assert.equal(hesit.pauseRatio, 0.5);
  assert.equal(hesit.fillerRate, 0.333);
  assert.equal(hesit.dropRate, 0.25);

  const baseNow = '2026-12-27T10:00:00.000Z';
  const cleanA = scheduleLine({ lineId: 'l-1', recalled: true, hesit: 0, nowIso: baseNow });
  const cleanB = scheduleLine({ lineId: 'l-1', recalled: true, hesit: 0, nowIso: baseNow });
  assert.deepEqual(cleanA, cleanB); // strictly deterministic

  const hesitant = scheduleLine({ lineId: 'l-1', recalled: true, hesit: 0.9, nowIso: baseNow });
  assert.ok(hesitant.intervalDays < cleanA.intervalDays);
  assert.equal(countDueLines([cleanA], '2026-12-29T00:00:00.000Z'), 1);
});

test('F28: number and quote-lock downgrades ink to amber on digit or quote drift', () => {
  const source = 'He boarded at platform 17 and said "close the cover before dusk".';
  const driftedDigit = detectNumberOrQuoteDrift(
    source,
    'He boarded at platform 70 and said "close the cover before dusk".',
  );
  assert.equal(driftedDigit.digitDrift, true);
  assert.equal(driftedDigit.hasDrift, true);

  const { result: locked } = applyNumberQuoteLock(
    source,
    'He boarded at platform 70 and said "close the cover before dusk".',
    {
      lineId: 'l-num',
      prob: 0.93,
      label: 'ink',
      evidence: source,
      state: 'inked',
      latencyMs: 110,
    },
  );
  assert.equal(locked.label, 'amber');
  assert.equal(locked.state, 'amber');

  const driftedQuote = detectNumberOrQuoteDrift(source, 'He boarded at platform 17 and said goodbye.');
  assert.equal(driftedQuote.quoteDrift, true);

  const clean = detectNumberOrQuoteDrift(source, source);
  assert.equal(clean.hasDrift, false);
});

test('F24: cross-chapter contradiction detector catches numeric and polarity conflicts with verbatim quotes', () => {
  const lines: BookLine[] = [
    {
      id: 'c1-1',
      ordinal: 1,
      chapter: 'Chapter 1',
      text: 'The morning train crossed 2 iron bridges before reaching the station.',
      lang: 'en',
    },
    {
      id: 'c2-1',
      ordinal: 2,
      chapter: 'Chapter 2',
      text: 'The morning train crossed 5 iron bridges before reaching the station.',
      lang: 'en',
    },
    {
      id: 'c1-2',
      ordinal: 3,
      chapter: 'Chapter 1',
      text: 'The old bookseller always kept the brass lantern lit beside the stall.',
      lang: 'en',
    },
    {
      id: 'c2-2',
      ordinal: 4,
      chapter: 'Chapter 2',
      text: 'The old bookseller never kept the brass lantern lit beside the stall.',
      lang: 'en',
    },
  ];

  const found = detectCrossChapterContradictions('test-book', lines);
  assert.equal(found.length, 2);
  assert.equal(found[0].kind, 'numeric');
  assert.equal(found[0].claimA.quote, lines[0].text);
  assert.equal(found[0].claimB.quote, lines[1].text);
  assert.equal(found[1].kind, 'negation');
});

test('F23: visual hint engine finds concrete entity, falls back to whisper, caches, and logs source', async () => {
  clearVisualHintState();
  assert.equal(extractConcreteEntity('A honeybee hovered above the flower.')?.entity, 'honeybee');
  assert.equal(extractConcreteEntity('Freedom depends on discipline.'), null);

  const foundHint = await resolveVisualHint(
    {
      lineId: 'l-bee',
      bookId: FIXTURE_BOOK_ID,
      text: 'A honeybee hovered near the brass bell.',
      stallMs: 5200,
      sessionId: 'sess-f23',
    },
    {
      searchImage: async (entity) => ({
        imageUrl: `https://example.test/${entity}.png`,
        attribution: 'Test search adapter',
        caption: `Visual cue: ${entity}`,
      }),
    },
  );
  assert.equal(foundHint.kind, 'image');
  assert.equal(foundHint.source, 'found');
  assert.equal(foundHint.cached, false);
  assert.match(foundHint.auxiliaryModel, /auxiliary/i);

  const cachedHint = await resolveVisualHint({
    lineId: 'l-bee',
    bookId: FIXTURE_BOOK_ID,
    text: 'A honeybee hovered near the brass bell.',
    stallMs: 6000,
    sessionId: 'sess-f23',
  });
  assert.equal(cachedHint.cached, true);
  assert.equal(cachedHint.source, 'found');

  const abstractHint = await resolveVisualHint({
    lineId: 'l-abs',
    bookId: FIXTURE_BOOK_ID,
    text: 'Forgetting begins the moment silence replaces speech.',
    stallMs: 5300,
    sessionId: 'sess-f23',
  });
  assert.equal(abstractHint.kind, 'whisper');
  assert.equal(abstractHint.source, 'whisper');

  const log = getHintAuditLog();
  assert.equal(log.length, 3);
  assert.equal(log[0].source, 'found');
  assert.equal(log[1].cached, true);
  assert.equal(log[2].source, 'whisper');
});

test('Day 3 HTTP routes: /api/fsrs/refresh, /api/contradictions, and /api/hint work end-to-end', async () => {
  clearFsrsStore();
  clearVisualHintState();

  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/fsrs/refresh') && req.method === 'POST') return handleFsrsRefresh(req, res);
    if (url.startsWith('/api/contradictions') && req.method === 'POST') return handleContradictions(req, res);
    if (url.startsWith('/api/hint') && req.method === 'POST') return handleHint(req, res);
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const fsrsRes = await fetch(`${base}/api/fsrs/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-day3',
        reviews: [{ lineId: FIXTURE_LINES[0].id, recalled: true, hesit: 0.4 }],
      }),
    });
    assert.equal(fsrsRes.status, 200);
    const fsrsJson = (await fsrsRes.json()) as { updated: unknown[]; totalTracked: number };
    assert.equal(fsrsJson.updated.length, 1);
    assert.equal(fsrsJson.totalTracked, 1);

    const ctrRes = await fetch(`${base}/api/contradictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: FIXTURE_BOOK_ID }),
    });
    assert.equal(ctrRes.status, 200);
    const ctrJson = (await ctrRes.json()) as { bookId: string; count: number };
    assert.equal(ctrJson.bookId, FIXTURE_BOOK_ID);
    assert.equal(typeof ctrJson.count, 'number');

    const hintRes = await fetch(`${base}/api/hint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lineId: FIXTURE_LINES[3].id,
        bookId: FIXTURE_BOOK_ID,
        text: FIXTURE_LINES[3].text,
        stallMs: 5200,
        sessionId: 'sess-http-f23',
      }),
    });
    assert.equal(hintRes.status, 200);
    const hintJson = (await hintRes.json()) as { kind: string; payload: { imageUrl?: string } };
    assert.equal(hintJson.kind, 'image');
    assert.ok(hintJson.payload.imageUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
