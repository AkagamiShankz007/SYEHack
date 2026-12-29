import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { extractEvidenceSentence, isExactQuoteInSource } from '../server/src/core/evidence.ts';
import {
  finish,
  markLines,
  MAX_MARK_LINES_PER_CALL,
  validateMarkRequest,
} from '../server/src/core/marking.ts';
import {
  classifyProbability,
  meetsFinishThreshold,
  PRISM_THRESHOLDS,
} from '../server/src/core/thresholds.ts';
import { lineStore } from '../server/src/core/lineStore.ts';
import { handleMark } from '../server/src/routes/mark.ts';
import { buildPrismQuestion, scoreLinesWithPrism } from '../server/src/sarvam/prism.ts';

test('F1: packages/contracts/schema.sql defines all 6 canonical tables', () => {
  const schemaPath = resolve(import.meta.dirname, '../packages/contracts/schema.sql');
  const sql = readFileSync(schemaPath, 'utf8');
  for (const table of ['books', 'lines', 'marks', 'fsrs_state', 'claims', 'sessions']) {
    assert.match(
      sql,
      new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`, 'i'),
      `Missing canonical table: ${table}`,
    );
  }
});

test('F13: frozen Prism thresholds enforce boundaries and never ink without evidence', () => {
  assert.equal(PRISM_THRESHOLDS.floor, 0.5);
  assert.equal(PRISM_THRESHOLDS.amber, 0.75);
  assert.equal(PRISM_THRESHOLDS.ink, 0.85);
  assert.equal(PRISM_THRESHOLDS.quoteLock, 0.9);
  assert.equal(PRISM_THRESHOLDS.finish, 0.9);

  assert.deepEqual(classifyProbability(0.749, true), { prob: 0.749, label: 'null', state: 'blank' });
  assert.deepEqual(classifyProbability(0.75, true), { prob: 0.75, label: 'amber', state: 'amber' });
  assert.deepEqual(classifyProbability(0.849, true), { prob: 0.849, label: 'amber', state: 'amber' });
  assert.deepEqual(classifyProbability(0.85, true), { prob: 0.85, label: 'ink', state: 'inked' });
  assert.deepEqual(classifyProbability(0.85, false), { prob: 0.85, label: 'amber', state: 'amber' });
  assert.deepEqual(classifyProbability(0.899, true), { prob: 0.899, label: 'ink', state: 'inked' });
  assert.deepEqual(classifyProbability(0.9, true), { prob: 0.9, label: 'ink', state: 'inked' });

  assert.equal(meetsFinishThreshold(0.899), false);
  assert.equal(meetsFinishThreshold(0.9), true);
});

test('F13: quoted-sentence evidence rule extracts verbatim sentence and rejects fabricated quotes', () => {
  const source =
    'The old bookseller unlocked his wooden stall. He kept a brass bell beside the ledger.';
  const quote = extractEvidenceSentence(source, 'He kept a brass bell near the ledger');
  assert.equal(quote, 'He kept a brass bell beside the ledger.');
  assert.equal(isExactQuoteInSource(source, quote), true);
  assert.equal(isExactQuoteInSource(source, 'He kept a silver trumpet beside the desk.'), false);
  assert.equal(extractEvidenceSentence(source, 'completely unrelated galaxy nebula'), undefined);
});

test('F2: buildPrismQuestion emits type "noul" Decisions API question shape', () => {
  const q = buildPrismQuestion(FIXTURE_LINES[0]);
  assert.equal(q.type, 'noul');
  assert.match(q.instructions, new RegExp(FIXTURE_LINES[0].text.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(q.criteria.true && q.criteria.false);
});

test('F2: 20 fixture answers return MarkResult with valid probability and grounded evidence', async () => {
  const first20 = FIXTURE_LINES.slice(0, 20);
  const results = [];

  for (const line of first20) {
    const out = await markLines(
      {
        bookId: FIXTURE_BOOK_ID,
        lineIds: [line.id],
        answer: line.text,
      },
      FIXTURE_LINES,
    );
    assert.equal(out.results.length, 1);
    const result = out.results[0];
    assert.equal(result.lineId, line.id);
    assert.ok(result.prob >= 0 && result.prob <= 1);
    assert.equal(result.label, 'ink');
    assert.equal(result.state, 'inked');
    assert.equal(result.evidence, line.text);
    assert.ok(result.latencyMs >= 0);
    results.push(result);
  }

  const summary = finish(results);
  assert.equal(summary.finished, true);
  assert.equal(summary.total, 20);
  assert.equal(summary.inkCount, 20);
  assert.equal(summary.amberCount, 0);
  assert.equal(summary.nullCount, 0);
  assert.equal(summary.finishQualifiedCount, 20);
});

test('F2: validateMarkRequest enforces contract bounds (<= 50 lines, hesit in 0..1)', () => {
  const tooMany = Array.from({ length: MAX_MARK_LINES_PER_CALL + 1 }, (_, i) => `l-${i}`);
  assert.equal(
    validateMarkRequest({ bookId: FIXTURE_BOOK_ID, lineIds: tooMany, answer: 'hi' }).ok,
    false,
  );
  assert.equal(
    validateMarkRequest({ bookId: FIXTURE_BOOK_ID, lineIds: ['l-1'], answer: 'hi', hesit: 1.2 }).ok,
    false,
  );
  assert.equal(
    validateMarkRequest({ bookId: FIXTURE_BOOK_ID, lineIds: ['l-1'], answer: 'hi', hesit: 0.4 }).ok,
    true,
  );
});

test('F2: scoreLinesWithPrism degrades gracefully to deterministic fallback on upstream error', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = 'test-key-never-logged';
  try {
    const scores = await scoreLinesWithPrism(FIXTURE_LINES[0].text, [FIXTURE_LINES[0]], {
      fetchImpl: async () => new Response('upstream error', { status: 500 }),
    });
    assert.equal(scores.length, 1);
    assert.equal(scores[0].mode, 'deterministic-fallback');
    assert.equal(scores[0].prob, 1);
    assert.equal(scores[0].evidence, FIXTURE_LINES[0].text);
  } finally {
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test('F2: POST /api/mark handles valid batch, demo-lane priority, and honest errors', async () => {
  const { book: testBook } = lineStore.put({
    rawText: FIXTURE_LINES.map((l) => l.text).join('\n'),
    title: 'Fixture Test Book',
    source: 'curated',
    format: 'txt',
    lang: 'en',
    explicitId: FIXTURE_BOOK_ID,
  });
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/mark') && req.method === 'POST') {
      return handleMark(req, res);
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const sampleLines = testBook.lines.slice(0, 3);
    const okRes = await fetch(`${baseUrl}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-lane': 'demo' },
      body: JSON.stringify({
        bookId: testBook.bookId,
        lineIds: sampleLines.map((l) => l.id),
        answer: sampleLines[0].text,
      }),
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as {
      results: Array<{ lineId: string; prob: number; label: string; evidence?: string }>;
      summary: { total: number; finished: boolean };
    };
    assert.equal(okJson.results.length, 3);
    assert.equal(okJson.summary.total, 3);
    assert.equal(okJson.summary.finished, true);
    assert.equal(okJson.results[0].label, 'ink');
    assert.equal(okJson.results[0].evidence, sampleLines[0].text);

    const tooManyRes = await fetch(`${baseUrl}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: FIXTURE_BOOK_ID,
        lineIds: Array.from({ length: 51 }, (_, i) => `id-${i}`),
        answer: 'test answer',
      }),
    });
    assert.equal(tooManyRes.status, 400);

    const missingBookRes = await fetch(`${baseUrl}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: 'does-not-exist',
        lineIds: ['id-1'],
        answer: 'test answer',
      }),
    });
    assert.equal(missingBookRes.status, 404);

    const badJsonRes = await fetch(`${baseUrl}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
});
