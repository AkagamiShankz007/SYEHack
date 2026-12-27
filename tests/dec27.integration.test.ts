import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  FIXTURE_BOOK_ID,
  FIXTURE_HABIT_STATE,
  FIXTURE_MARKS,
  FIXTURE_SESSION_EVENTS,
} from '../packages/fixtures/index.ts';
import { handleGetRedteam, handlePostShareCard } from '../server/src/routes/share.ts';

test('Dec 27 HTTP routes serve POST /api/share/card and GET /api/redteam', async () => {
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/share/card') && req.method === 'POST') return handlePostShareCard(req, res);
    if (url.startsWith('/api/redteam') && req.method === 'GET') return handleGetRedteam(req, res);
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const shareRes = await fetch(`${baseUrl}/api/share/card`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: FIXTURE_BOOK_ID,
        marks: FIXTURE_MARKS,
        habit: FIXTURE_HABIT_STATE,
        events: FIXTURE_SESSION_EVENTS,
      }),
    });
    assert.equal(shareRes.status, 200);
    const shareBody = (await shareRes.json()) as {
      card: { width: number; height: number; honestAccuracyPct: number; svg: string };
      reel: { totalDurationMs: number; beats: unknown[] };
    };
    assert.equal(shareBody.card.width, 1080);
    assert.equal(shareBody.card.height, 1350);
    assert.equal(shareBody.card.honestAccuracyPct, 20);
    assert.ok(shareBody.card.svg.startsWith('<svg'));
    assert.ok(shareBody.reel.totalDurationMs <= 20000);
    assert.equal(shareBody.reel.beats.length, FIXTURE_SESSION_EVENTS.length);

    const rtRes = await fetch(`${baseUrl}/api/redteam`);
    assert.equal(rtRes.status, 200);
    const rtBody = (await rtRes.json()) as { total: number; passed: number; failed: number };
    assert.equal(rtBody.total, 24);
    assert.equal(rtBody.passed, 24);
    assert.equal(rtBody.failed, 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
