import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { FIXTURE_BOOK_ID } from '../packages/fixtures/index.ts';
import { handleGetBookProgress, handleGetEpisodes, handleGetMomentum } from '../server/src/routes/episodes.ts';
import { handleRepairHabit } from '../server/src/routes/habit.ts';

test('Dec 26 HTTP routes serve episodes, progress, momentum, and 90s streak repair', async () => {
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/episodes/') && req.method === 'GET') return handleGetEpisodes(req, res);
    if (url.startsWith('/api/progress/') && req.method === 'GET') return handleGetBookProgress(req, res);
    if (url.startsWith('/api/momentum') && req.method === 'GET') return handleGetMomentum(req, res);
    if (url.startsWith('/api/habit/repair') && req.method === 'POST') return handleRepairHabit(req, res);
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const epRes = await fetch(`${baseUrl}/api/episodes/${FIXTURE_BOOK_ID}?chaptersPerDay=1&chapter=1`);
    assert.equal(epRes.status, 200);
    const epBody = (await epRes.json()) as {
      plan: { cliffhangerAt: number; chapters: unknown[] };
      recap: { upToOrdinal: number };
    };
    assert.equal(epBody.plan.cliffhangerAt, 20);
    assert.equal(epBody.plan.chapters.length, 2);
    assert.equal(epBody.recap.upToOrdinal, 20);

    const progRes = await fetch(`${baseUrl}/api/progress/${FIXTURE_BOOK_ID}`);
    assert.equal(progRes.status, 200);
    const progBody = (await progRes.json()) as { totalLines: number; momentum: { dueLinesToday: number } };
    assert.equal(progBody.totalLines, 40);
    assert.equal(progBody.momentum.dueLinesToday, 6);

    const momRes = await fetch(`${baseUrl}/api/momentum?bookId=${FIXTURE_BOOK_ID}`);
    assert.equal(momRes.status, 200);
    const momBody = (await momRes.json()) as { projections: { bookId: string }[] };
    assert.equal(momBody.projections[0].bookId, FIXTURE_BOOK_ID);

    const badRepair = await fetch(`${baseUrl}/api/habit/repair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-dec26', elapsedSeconds: 30 }),
    });
    assert.equal(badRepair.status, 400);

    const okRepair = await fetch(`${baseUrl}/api/habit/repair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'dev-dec26', elapsedSeconds: 90 }),
    });
    assert.equal(okRepair.status, 200);
    const repaired = (await okRepair.json()) as { streakDays: number; xp: number };
    assert.equal(repaired.streakDays, 1);
    assert.equal(repaired.xp, 15);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
