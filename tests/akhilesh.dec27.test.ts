import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { computeHesitationMetrics } from '../server/src/core/hesitation.ts';
import { lineStore } from '../server/src/core/lineStore.ts';
import {
  applyReturningMarks,
  blankLinesForRecall,
  clearReturningSnapshots,
  getReturningSnapshot,
} from '../server/src/core/returning.ts';
import { sessionManager } from '../server/src/core/session.ts';
import { handleTranslate } from '../server/src/routes/translate.ts';
import {
  SAARAS_REALTIME_WS_URL,
  getSaarasRealtimeConfig,
  transcribeAudioClip,
} from '../server/src/sarvam/stt.ts';
import { translateText } from '../server/src/sarvam/translate.ts';

test('F10: Mayura adapter uses /translate with code-mixed Hinglish and fails honestly without key', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    await assert.rejects(() => translateText('Hello', 'hinglish'), /SARVAM_API_KEY/);
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }

  const prevFetch = globalThis.fetch;
  process.env.SARVAM_API_KEY = 'test-mayura-key';
  let capturedBody: Record<string, unknown> | null = null;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ translated_text: 'Kitaab band karo aur yaad karke bolo.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const out = await translateText('Close the book and recall.', 'hinglish', { sourceLang: 'en' });
    assert.equal(out, 'Kitaab band karo aur yaad karke bolo.');
    assert.equal(capturedBody?.model, 'mayura:v1');
    assert.equal(capturedBody?.mode, 'code-mixed');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    else delete process.env.SARVAM_API_KEY;
  }
});

test('F10: POST /api/translate returns honest 503 when SARVAM_API_KEY is unset', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  const server = http.createServer((req, res) => void handleTranslate(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello', targetLang: 'hinglish' }),
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { fallback: string };
    assert.ok(body.fallback.length > 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }
});

test('F16: Saaras v4 adapter exposes raw timings and hesitation metrics detect pause>350ms + fillers', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  const prevFetch = globalThis.fetch;
  process.env.SARVAM_API_KEY = 'test-saaras-key';
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        transcript: 'um The bell rang',
        language_code: 'en-IN',
        timestamps: {
          words: ['um', 'The', 'bell', 'rang'],
          start_time_seconds: [0.0, 0.7, 1.0, 1.8],
          end_time_seconds: [0.2, 0.9, 1.2, 2.0],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;

  try {
    const res = await transcribeAudioClip(Buffer.from('RIFF'));
    assert.equal(res.words.length, 4);
    assert.equal(res.words[1].startMs, 700);
    assert.ok(getSaarasRealtimeConfig('en-IN').url.startsWith(SAARAS_REALTIME_WS_URL));

    const metrics = computeHesitationMetrics(res.words, 'The brass bell rang loudly');
    assert.equal(metrics.longPauseCount, 2);
    assert.equal(metrics.fillerCount, 1);
    assert.ok(metrics.pauseRatio > 0.6);
    assert.ok(metrics.fillerRate === 0.25);
    assert.ok(metrics.dropRate > 0);
    assert.ok(metrics.hesit > 0 && metrics.hesit <= 1);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    else delete process.env.SARVAM_API_KEY;
  }
});

test('F12: returning page blanks lines, applies marks, pushes WS events, and persists snapshot', () => {
  lineStore.clear();
  sessionManager.clear();
  clearReturningSnapshots();

  const { book } = lineStore.put({
    rawText: 'Line one.\nLine two.',
    title: 'Recall Test',
    source: 'paste',
    format: 'txt',
  });
  const session = sessionManager.create({ bookId: book.bookId });

  const blanked = blankLinesForRecall({ sessionId: session.id, bookId: book.bookId });
  assert.equal(blanked.blankCount, 2);

  const updated = applyReturningMarks({
    sessionId: session.id,
    bookId: book.bookId,
    marks: [
      {
        lineId: book.lines[0].id,
        prob: 0.93,
        label: 'ink',
        evidence: 'Line one.',
        state: 'inked',
        latencyMs: 120,
      },
      {
        lineId: book.lines[1].id,
        prob: 0.78,
        label: 'amber',
        evidence: 'Line two.',
        state: 'amber',
        latencyMs: 140,
      },
    ],
    words: [
      { word: 'Line', startMs: 0, endMs: 200 },
      { word: 'one', startMs: 700, endMs: 900 },
    ],
  });

  assert.equal(updated.inkedCount, 1);
  assert.equal(updated.amberCount, 1);
  assert.equal(getReturningSnapshot(session.id)?.lastHesitation?.longPauseCount, 1);

  const events = sessionManager.eventsSince(session.id, 0);
  assert.ok(events.some((e) => e.t === 'ink'));
  assert.ok(events.some((e) => e.t === 'word_timings'));
});
