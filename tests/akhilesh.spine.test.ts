import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  computeLineId,
  lineStore,
  reconstructText,
} from '../server/src/core/lineStore.ts';
import { MarkPriorityQueue } from '../server/src/core/markQueue.ts';
import { metrics } from '../server/src/core/metrics.ts';
import { sessionManager } from '../server/src/core/session.ts';
import {
  handleCreateSession,
  handleGetMetrics,
  handleGetSession,
} from '../server/src/routes/session.ts';

test('lineStore preserves byte-identical round-trip, stable sha256 IDs, and idempotent re-ingest', () => {
  lineStore.clear();
  const sample = '# Chapter 1: Arrival\nThe bell rang once.\nThe gate swung open.';

  const first = lineStore.put({
    rawText: sample,
    title: 'Arrival',
    source: 'paste',
    format: 'txt',
    lang: 'en',
  });
  assert.equal(first.deduplicated, false);
  assert.equal(reconstructText(first.book.lines), sample);

  for (const line of first.book.lines) {
    assert.equal(line.id, computeLineId(first.book.bookId, line.ordinal, line.text));
  }

  const second = lineStore.put({
    rawText: sample,
    title: 'Arrival duplicate',
    source: 'paste',
    format: 'txt',
    lang: 'en',
  });
  assert.equal(second.deduplicated, true);
  assert.equal(second.book.bookId, first.book.bookId);
  assert.deepEqual(second.book.lines, first.book.lines);
});

test('MarkPriorityQueue caps concurrency at 3 and prioritizes demo-lane jobs', async () => {
  const queue = new MarkPriorityQueue(3);
  let active = 0;
  let maxActive = 0;
  const order: string[] = [];

  const makeJob = (id: string, delayMs: number) => async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    order.push(`start:${id}`);
    await new Promise((r) => setTimeout(r, delayMs));
    active -= 1;
    return id;
  };

  const p1 = queue.enqueue(makeJob('n1', 30), 'normal');
  const p2 = queue.enqueue(makeJob('n2', 30), 'normal');
  const p3 = queue.enqueue(makeJob('n3', 30), 'normal');
  const p4 = queue.enqueue(makeJob('n4', 10), 'normal');
  const pDemo = queue.enqueue(makeJob('demo1', 10), 'demo');

  const results = await Promise.all([p1, p2, p3, p4, pDemo]);
  assert.deepEqual(results, ['n1', 'n2', 'n3', 'n4', 'demo1']);
  assert.ok(maxActive <= 3, `Expected maxActive <= 3, got ${maxActive}`);
  assert.equal(order[3], 'start:demo1', 'Demo-lane job should start before queued normal job n4');
});

test('sessionManager emits replayable SessionEvent frames and updates line states', () => {
  lineStore.clear();
  sessionManager.clear();
  const { book } = lineStore.put({
    rawText: 'Line one.\nLine two.',
    title: 'Test',
    source: 'paste',
    format: 'txt',
  });

  const session = sessionManager.create({ bookId: book.bookId, demoLane: true });
  assert.equal(session.events.length, 1);
  assert.equal(session.events[0].t, 'ingest');

  const before = Date.now() - 1;
  const ev = sessionManager.emit(session.id, 'ink', { lineId: book.lines[0].id, prob: 0.94 });
  assert.ok(ev);
  assert.equal(sessionManager.get(session.id)?.lineStates[book.lines[0].id], 'inked');

  const replayed = sessionManager.eventsSince(session.id, before);
  assert.ok(replayed.some((e) => e.t === 'ink'));
});

test('POST /api/session, GET /api/session/:id, and GET /api/metrics work over HTTP', async () => {
  lineStore.clear();
  sessionManager.clear();
  metrics.reset();

  const { book } = lineStore.put({
    rawText: 'One line.\nAnother line.',
    title: 'HTTP Test',
    source: 'paste',
    format: 'txt',
  });

  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    const method = req.method ?? 'GET';
    if (url === '/api/session' && method === 'POST') return handleCreateSession(req, res);
    if (url.startsWith('/api/session/') && method === 'GET') {
      const id = new URL(url, 'http://localhost').pathname.split('/')[3] ?? '';
      return handleGetSession(req, res, id);
    }
    if (url.startsWith('/api/metrics') && method === 'GET') return handleGetMetrics(req, res);
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: book.bookId, lang: 'en', demoLane: true }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: string; wsPath: string; lineCount: number };
    assert.equal(created.lineCount, 2);
    assert.equal(created.wsPath, `/session/${created.id}`);

    const getRes = await fetch(`${baseUrl}/api/session/${created.id}`);
    assert.equal(getRes.status, 200);
    const loaded = (await getRes.json()) as { id: string; events: unknown[] };
    assert.equal(loaded.id, created.id);
    assert.ok(loaded.events.length >= 1);

    const metricsRes = await fetch(`${baseUrl}/api/metrics`);
    assert.equal(metricsRes.status, 200);
    const snap = (await metricsRes.json()) as { sessionCount: number; uptimeMs: number };
    assert.equal(snap.sessionCount, 1);
    assert.ok(snap.uptimeMs >= 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
