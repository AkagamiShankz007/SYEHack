import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { handleClaimHabit, handleGetHabit } from '../server/src/routes/habit.ts';

test('GET /api/habit and POST /api/habit/claim round-trip HabitState over HTTP', async () => {
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/habit/claim') && req.method === 'POST') {
      return handleClaimHabit(req, res);
    }
    if (url.startsWith('/api/habit') && req.method === 'GET') {
      return handleGetHabit(req, res);
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const getRes = await fetch(`${baseUrl}/api/habit?deviceId=test-device-1`);
    assert.equal(getRes.status, 200);
    const initial = (await getRes.json()) as { streakDays: number; xp: number; level: number };
    assert.equal(initial.streakDays, 0);
    assert.equal(initial.xp, 0);
    assert.equal(initial.level, 1);

    const postRes = await fetch(`${baseUrl}/api/habit/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'test-device-1', minutes: 10 }),
    });
    assert.equal(postRes.status, 200);
    const updated = (await postRes.json()) as { streakDays: number; xp: number; level: number };
    assert.equal(updated.streakDays, 1);
    assert.equal(updated.xp, 25);
    assert.equal(updated.level, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
