import assert from 'node:assert/strict';
import test from 'node:test';
import { createAppServer } from '../server/src/index.ts';

test('F2/S1: session token is single-use and WS typed path marks lines and emits forecast', async () => {
  const server = createAppServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const sessRes = await fetch(`http://127.0.0.1:${port}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: 'sample-indian-railways-dates',
        sectionId: 'sample-indian-railways-dates#1',
        deviceId: 'test-device',
        lang: 'en',
      }),
    });
    assert.equal(sessRes.status, 201);
    const sess = (await sessRes.json()) as { id: string; token: string };
    assert.ok(sess.token, 'session must issue a single-use token');

    // First connection with valid token succeeds and typed path returns done + forecast
    const events = await new Promise<Array<{ event?: string; forecast?: { totalLines: number }; results?: unknown[] }>>(
      (resolve, reject) => {
        const received: Array<{ event?: string; forecast?: { totalLines: number }; results?: unknown[] }> = [];
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/recall?sessionId=${sess.id}&token=${sess.token}`);
        ws.addEventListener('message', (evt) => {
          const msg = JSON.parse(String(evt.data)) as { event?: string; forecast?: { totalLines: number }; results?: unknown[] };
          received.push(msg);
          if (msg.event === 'ready') {
            ws.send(
              JSON.stringify({
                event: 'text',
                text: "India's first passenger train ran on 16 April 1854 between Bori Bunder and Thane.",
              }),
            );
          } else if (msg.event === 'done') {
            ws.close();
            resolve(received);
          }
        });
        ws.addEventListener('error', (err) => reject(err));
      },
    );

    const done = events.find((e) => e.event === 'done');
    assert.ok(done, 'WS must emit done event for typed path');
    assert.ok(Array.isArray(done.results) && done.results.length >= 4);
    assert.ok(done.forecast && done.forecast.totalLines >= 4);

    // Reusing the same single-use token must fail with 4401
    const closeCode = await new Promise<number>((resolve) => {
      const ws2 = new WebSocket(`ws://127.0.0.1:${port}/ws/recall?sessionId=${sess.id}&token=${sess.token}`);
      ws2.addEventListener('close', (evt) => resolve(evt.code));
    });
    assert.equal(closeCode, 4401, 'reused token must be rejected with 4401');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
