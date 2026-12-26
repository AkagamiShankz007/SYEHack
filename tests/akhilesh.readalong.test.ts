import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { lineStore } from '../server/src/core/lineStore.ts';
import {
  clearReadAlongCache,
  playReadAlongLine,
  setReadAlongPaused,
} from '../server/src/core/readAlong.ts';
import { sessionManager } from '../server/src/core/session.ts';
import { handleAudio } from '../server/src/routes/audio.ts';
import { synthesizeSpeech } from '../server/src/sarvam/tts.ts';

test('F9: Bulbul v4 TTS adapter hits /text-to-speech with api-subscription-key and fails honestly without key', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    await assert.rejects(() => synthesizeSpeech('Read aloud', 'hi'), /SARVAM_API_KEY/);
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }

  const prevFetch = globalThis.fetch;
  process.env.SARVAM_API_KEY = 'test-tts-key';
  let calledUrl = '';
  let sentKey: string | null = null;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calledUrl = typeof input === 'string' ? input : input.toString();
    sentKey = new Headers(init?.headers).get('api-subscription-key');
    return new Response(JSON.stringify({ audios: [Buffer.from('WAVDATA').toString('base64')] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const wav = await synthesizeSpeech('Namaste', 'hi');
    assert.ok(calledUrl.endsWith('/text-to-speech'));
    assert.equal(sentKey, 'test-tts-key');
    assert.equal(wav.toString('utf8'), 'WAVDATA');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    else delete process.env.SARVAM_API_KEY;
  }
});

test('F9: read-along audio loop prefetches, caches, pauses/resumes, and emits word_timings on 3 books', async () => {
  lineStore.clear();
  sessionManager.clear();
  clearReadAlongCache();
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;

  try {
    const books = [
      { title: 'Book A', text: 'First line alpha.\nSecond line beta.\nThird line gamma.\nFourth line delta.' },
      { title: 'Book B', text: 'Quiet room.\nOpen ledger.\nBrass bell.\nWarm ink.' },
      { title: 'Book C', text: 'Morning train.\nCity station.\nPaper ticket.\nFinal stop.' },
    ];

    for (const sample of books) {
      const { book } = lineStore.put({
        rawText: sample.text,
        title: sample.title,
        source: 'curated',
        format: 'txt',
      });
      const session = sessionManager.create({ bookId: book.bookId });

      const first = await playReadAlongLine({
        sessionId: session.id,
        bookId: book.bookId,
        lineIndex: 0,
        lang: 'en',
      });
      assert.equal(first.cacheHit, false);
      assert.equal(first.prefetchedLineIds.length, 2);
      assert.equal(first.current.source, 'estimated-no-key');
      assert.ok(first.current.words.length > 0);

      // Next line should already be in cache due to prefetch.
      const second = await playReadAlongLine({
        sessionId: session.id,
        bookId: book.bookId,
        lineIndex: 1,
        lang: 'en',
      });
      assert.equal(second.cacheHit, true);

      const paused = setReadAlongPaused(session.id, true);
      assert.equal(paused?.status, 'paused');
      const resumed = setReadAlongPaused(session.id, false);
      assert.equal(resumed?.status, 'playing');

      const timingEvents = sessionManager.eventsSince(session.id, 0).filter((e) => e.t === 'word_timings');
      assert.ok(timingEvents.length >= 2);
    }
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }
});

test('F9: POST /api/audio returns honest 503 when SARVAM_API_KEY is unset', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  const server = http.createServer((req, res) => void handleAudio(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Read this line', lang: 'en' }),
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { error: string; fallback: string };
    assert.match(body.error, /SARVAM_API_KEY/);
    assert.ok(body.fallback.length > 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }
});
