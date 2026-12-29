/**
 * F2/S1 smoke script — exercises POST /api/session -> WS /ws/recall -> typed retell -> live ink -> done + forecast.
 */
import { createAppServer } from '../server/src/index.ts';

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
      deviceId: 'smoke-loop',
      lang: 'en',
    }),
  });
  const sess = (await sessRes.json()) as { id: string; token: string };

  const startedAt = Date.now();
  const done = await new Promise<Record<string, unknown>>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/recall?sessionId=${sess.id}&token=${sess.token}`);
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
      if (msg.event === 'ready') {
        ws.send(JSON.stringify({
          event: 'text',
          text: "India's first passenger train ran on 16 April 1854 between Bori Bunder and Thane. It covered 34 kilometres.",
        }));
      } else if (msg.event === 'done') {
        ws.close();
        resolve(msg);
      }
    });
    ws.addEventListener('error', reject);
  });

  console.log('smoke-loop done in', Date.now() - startedAt, 'ms');
  console.log('mode:', done.mode, 'summary:', done.summary, 'msFromDoneToVerdict:', done.msFromDoneToVerdict);
  console.log('forecast:', (done.forecast as { sentence?: string })?.sentence);
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
