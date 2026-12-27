import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { buildChapterMap } from '../server/src/core/chapterMap.ts';
import { runDeterministicReplay } from '../server/src/core/replay.ts';
import { handleReplay } from '../server/src/routes/replay.ts';
import {
  clearOfflineQueue,
  enqueueOfflineItem,
  flushOfflineQueue,
  getOfflineQueue,
} from '../web/src/lib/offlineQueue.ts';

test('F18: buildChapterMap computes fog, partial, and clear chapter states', () => {
  const ch1 = FIXTURE_LINES.filter((l) => l.chapter === FIXTURE_LINES[0].chapter);
  const ch2 = FIXTURE_LINES.filter((l) => l.chapter !== FIXTURE_LINES[0].chapter);
  const states: Record<string, 'unread' | 'read' | 'blank' | 'spoken' | 'inked' | 'amber'> = {};
  for (const line of ch1) states[line.id] = 'inked';
  if (ch2[0]) states[ch2[0].id] = 'amber';

  const map = buildChapterMap('book-test', FIXTURE_LINES, states);
  assert.equal(map.totalChapters, 2);
  assert.equal(map.clearedChapters, 1);
  assert.equal(map.nodes[0].fogState, 'clear');
  assert.equal(map.nodes[1].fogState, 'partial');
});

test('F29: deterministic replay produces byte-identical hashes over repeated runs and HTTP', async () => {
  const turns = FIXTURE_LINES.slice(0, 4).map((line) => ({ line, answer: line.text }));
  const report = runDeterministicReplay(turns, 3);
  assert.equal(report.deterministic, true);
  assert.equal(report.hashes.length, 3);
  assert.equal(new Set(report.hashes).size, 1);

  const server = http.createServer((req, res) => void handleReplay(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turns, runs: 3 }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { deterministic: boolean; hashes: string[] };
    assert.equal(body.deterministic, true);
    assert.equal(body.hashes[0], report.hashes[0]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('F48: offline queue persists items, retries failures honestly, and flushes on reconnect', async () => {
  clearOfflineQueue();
  enqueueOfflineItem('/api/mark', { bookId: 'b1', lineIds: ['l1'], answer: 'hello' });
  enqueueOfflineItem('/api/mark', { bookId: 'b1', lineIds: ['l2'], answer: 'world' });
  assert.equal(getOfflineQueue().length, 2);

  let callIdx = 0;
  const result = await flushOfflineQueue('http://localhost:3001', (async () => {
    callIdx += 1;
    if (callIdx === 1) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    return new Response(JSON.stringify({ error: 'offline' }), { status: 503 });
  }) as typeof fetch);

  assert.equal(result.flushed, 1);
  assert.equal(result.remaining, 1);
  assert.equal(getOfflineQueue().length, 1);
  clearOfflineQueue();
});
