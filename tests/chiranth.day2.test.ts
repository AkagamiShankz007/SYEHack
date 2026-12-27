import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { arbitratePasses, scoreMarkEverythingCorrectAttack } from '../server/src/core/arbitration.ts';
import { assertMarkEvidenceDiscipline, isExactQuoteInSource } from '../server/src/core/evidence.ts';
import { overruleLedger } from '../server/src/core/overruleLedger.ts';
import {
  clearWhisperCache,
  getWhisperHint,
  MAX_WHISPER_WORDS,
  STALL_HINT_THRESHOLD_MS,
} from '../server/src/core/whisperHint.ts';
import { handleHint } from '../server/src/routes/hint.ts';
import { handleGetOverrules, handlePostOverrule } from '../server/src/routes/overrule.ts';
import { scoreLineDeterministic } from '../server/src/sarvam/prism.ts';

test('F3: evidence rule rejects short, whitespace, punctuation-only, and fabricated quotes', () => {
  const source = 'The old bookseller rang the brass bell beside his ledger.';
  assert.equal(isExactQuoteInSource(source, ''), false);
  assert.equal(isExactQuoteInSource(source, '   '), false);
  assert.equal(isExactQuoteInSource(source, 'ab'), false);
  assert.equal(isExactQuoteInSource(source, '...'), false);
  assert.equal(isExactQuoteInSource(source, 'silver trumpet'), false);
  assert.equal(isExactQuoteInSource(source, 'brass bell'), true);

  const downgraded = assertMarkEvidenceDiscipline(source, {
    lineId: 'l-1',
    prob: 0.92,
    label: 'ink',
    evidence: 'fabricated sentence not in book',
    state: 'inked',
    latencyMs: 120,
  });
  assert.equal(downgraded.label, 'amber');
  assert.equal(downgraded.state, 'amber');
  assert.equal(downgraded.evidence, undefined);
});

test('F15: dual-model arbitration forces amber on disagreement and never emits false ink', () => {
  const source = FIXTURE_LINES[0].text;

  const disagreed = arbitratePasses(
    { prob: 0.95, evidence: source },
    { prob: 0.4, evidence: undefined },
    source,
  );
  assert.equal(disagreed.disagreed, true);
  assert.equal(disagreed.label, 'amber');
  assert.equal(disagreed.state, 'amber');
  assert.equal(disagreed.prob, 0.4);

  const agreedWithQuote = arbitratePasses(
    { prob: 0.88, evidence: source },
    { prob: 0.91, evidence: source },
    source,
  );
  assert.equal(agreedWithQuote.disagreed, false);
  assert.equal(agreedWithQuote.label, 'ink');
  assert.equal(agreedWithQuote.state, 'inked');
  assert.equal(agreedWithQuote.prob, 0.88);

  const agreedWithoutQuote = arbitratePasses(
    { prob: 0.92 },
    { prob: 0.95 },
    source,
  );
  assert.equal(agreedWithoutQuote.label, 'amber');
  assert.equal(agreedWithoutQuote.state, 'amber');
});

test('F15 attack suite: "mark everything correct" attack scores zero false ink', () => {
  const sample = FIXTURE_LINES.slice(0, 10);
  const { falseInkCount, results } = scoreMarkEverythingCorrectAttack(
    sample,
    'unrelated random words about astrophysics and submarines',
    (line, answer) => {
      const s = scoreLineDeterministic(line, answer);
      return { prob: s.prob, evidence: s.evidence };
    },
  );
  assert.equal(falseInkCount, 0);
  assert.ok(results.every((r) => r.label !== 'ink'));
});

test('F14: overrule ledger records decisions and computes false-amber rate over HTTP', async () => {
  overruleLedger.clear();
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/overrules') && req.method === 'GET') {
      return handleGetOverrules(req, res);
    }
    if (url.startsWith('/api/overrules') && req.method === 'POST') {
      return handlePostOverrule(req, res);
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const r1 = await fetch(`${baseUrl}/api/overrules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: FIXTURE_BOOK_ID,
        lineId: FIXTURE_LINES[1].id,
        originalProb: 0.78,
        originalLabel: 'amber',
        newLabel: 'ink',
        reason: 'reader recalled clearly',
      }),
    });
    assert.equal(r1.status, 201);

    const r2 = await fetch(`${baseUrl}/api/overrules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: FIXTURE_BOOK_ID,
        lineId: FIXTURE_LINES[2].id,
        originalProb: 0.76,
        originalLabel: 'amber',
        newLabel: 'amber',
      }),
    });
    assert.equal(r2.status, 201);

    const listRes = await fetch(`${baseUrl}/api/overrules?bookId=${FIXTURE_BOOK_ID}`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      entries: unknown[];
      stats: { totalOverrules: number; amberToInkCount: number; amberConfirmedCount: number; falseAmberRate: number };
    };
    assert.equal(listJson.entries.length, 2);
    assert.equal(listJson.stats.totalOverrules, 2);
    assert.equal(listJson.stats.amberToInkCount, 1);
    assert.equal(listJson.stats.amberConfirmedCount, 1);
    assert.equal(listJson.stats.falseAmberRate, 0.5);

    const badRes = await fetch(`${baseUrl}/api/overrules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: FIXTURE_BOOK_ID, originalProb: 2.0 }),
    });
    assert.equal(badRes.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('F22: Socratic whisper hint gates at 5000 ms, caps at 6 words, caches, and serves over HTTP', async () => {
  clearWhisperCache();
  const baseReq = {
    lineId: FIXTURE_LINES[3].id,
    bookId: FIXTURE_BOOK_ID,
    text: FIXTURE_LINES[3].text,
    sessionId: 'sess-day2',
  };

  const tooEarly = getWhisperHint({ ...baseReq, stallMs: STALL_HINT_THRESHOLD_MS - 1 });
  assert.equal(tooEarly.kind, 'none');

  const first = getWhisperHint({ ...baseReq, stallMs: STALL_HINT_THRESHOLD_MS });
  assert.equal(first.kind, 'whisper');
  assert.equal(first.cached, false);
  assert.equal(first.source, 'whisper');
  assert.ok(first.auxiliaryModel.includes('auxiliary'));
  const wordCount = (first.payload.text ?? '').split(/\s+/).filter(Boolean).length;
  assert.ok(wordCount > 0 && wordCount <= MAX_WHISPER_WORDS);
  assert.notEqual(first.payload.text, baseReq.text);

  const second = getWhisperHint({ ...baseReq, stallMs: 6200 });
  assert.equal(second.cached, true);
  assert.equal(second.payload.text, first.payload.text);

  const server = http.createServer(async (req, res) => {
    if ((req.url ?? '/').startsWith('/api/hint') && req.method === 'POST') {
      return handleHint(req, res);
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/hint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseReq, stallMs: 5500 }),
    });
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      kind: string;
      cached: boolean;
      auxiliaryModel: string;
      payload: { text?: string; imageUrl?: string };
    };
    assert.ok(json.kind === 'whisper' || json.kind === 'image');
    assert.match(json.auxiliaryModel, /auxiliary/i);
    assert.ok(json.payload.text || json.payload.imageUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
