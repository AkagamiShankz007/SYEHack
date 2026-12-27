import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { FIXTURE_BOOK_ID } from '../packages/fixtures/index.ts';
import { handlePreread } from '../server/src/routes/preread.ts';

test('F20: POST /api/preread scores a pre-read prediction through markLines()', async () => {
  const server = http.createServer(async (req, res) => {
    if ((req.url ?? '/').startsWith('/api/preread') && req.method === 'POST') {
      return handlePreread(req, res);
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/preread`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: FIXTURE_BOOK_ID,
        prediction: 'The morning train arrives before the mist lifts from the river.',
      }),
    });
    assert.equal(res.status, 200);
    const json = (await res.json()) as { results: unknown[]; baselineRecallPct: number };
    assert.equal(json.results.length, 3);
    assert.ok(json.baselineRecallPct >= 0 && json.baselineRecallPct <= 100);

    const bad = await fetch(`http://127.0.0.1:${port}/api/preread`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: FIXTURE_BOOK_ID }),
    });
    assert.equal(bad.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
