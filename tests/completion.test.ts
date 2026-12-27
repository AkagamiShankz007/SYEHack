import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { IntakeError, ingestDocument } from '../server/src/core/intake.ts';
import { scheduleNextReview } from '../server/src/core/schedule.ts';
import { handleGenerate } from '../server/src/routes/generate.ts';
import { handleIngest } from '../server/src/routes/ingest.ts';
import { handleProgress } from '../server/src/routes/progress.ts';

test('SSRF guard blocks http://, loopback, and private RFC1918 URLs in intake pipeline', async () => {
  const blockedUrls = [
    'http://example.com/book.txt',
    'https://localhost:3001/api/metrics',
    'https://127.0.0.1/secret',
    'https://192.168.1.10/internal',
    'https://10.0.0.1/admin',
  ];
  for (const url of blockedUrls) {
    await assert.rejects(
      () => ingestDocument({ mode: 'url', url }),
      (err: unknown) => err instanceof IntakeError && err.code === 'INVALID_URL' && err.status === 400,
    );
  }
});

test('scheduleNextReview expands deterministically for reviewCount >= 2 (capped at 180 days)', () => {
  const base = new Date('2026-12-28T00:00:00.000Z');
  const diffDays = (d: Date) => Math.round((d.getTime() - base.getTime()) / (24 * 60 * 60 * 1000));
  assert.equal(diffDays(scheduleNextReview(0, base)), 1);
  assert.equal(diffDays(scheduleNextReview(1, base)), 7);
  assert.equal(diffDays(scheduleNextReview(2, base)), 14);
  assert.equal(diffDays(scheduleNextReview(3, base)), 28);
  assert.equal(diffDays(scheduleNextReview(4, base)), 56);
  assert.equal(diffDays(scheduleNextReview(10, base)), 180);
});

test('legacy /api/ingest, /api/generate, and /api/progress all respond cleanly without 501', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;

  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/ingest')) return handleIngest(req, res);
    if (url.startsWith('/api/generate')) return handleGenerate(req, res);
    if (url.startsWith('/api/progress')) return handleProgress(req, res);
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const ingestRes = await fetch(`${baseUrl}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'paste', title: 'Alias Test', text: 'One.\nTwo.' }),
    });
    assert.equal(ingestRes.status, 201);

    const genRes = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'The morning train arrived before mist lifted. The bookseller kept a brass bell. Recall brings ink back.',
      }),
    });
    assert.equal(genRes.status, 200);
    const gen = (await genRes.json()) as { mode: string; ideas: string[]; flashcards: unknown[] };
    assert.equal(gen.mode, 'extractive-fallback');
    assert.ok(gen.ideas.length >= 2);
    assert.equal(gen.flashcards.length, 3);

    const postProg = await fetch(`${baseUrl}/api/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'qa-dev', moduleId: 'mod-1' }),
    });
    assert.equal(postProg.status, 200);
    const progData = (await postProg.json()) as { totalCompleted: number };
    assert.equal(progData.totalCompleted, 1);

    const getProg = await fetch(`${baseUrl}/api/progress?deviceId=qa-dev`);
    assert.equal(getProg.status, 200);
    const loaded = (await getProg.json()) as { totalCompleted: number };
    assert.equal(loaded.totalCompleted, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }
});
