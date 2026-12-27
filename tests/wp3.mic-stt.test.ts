import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { handleStt } from '../server/src/routes/stt.ts';
import { float32ToInt16Chunk, int16ToBase64 } from '../web/src/lib/mic.ts';

test('WP3: float32ToInt16Chunk converts PCM audio to Int16 within bounds and encodes base64', () => {
  const input = new Float32Array([-1.5, -0.5, 0, 0.5, 1.5]);
  const chunk = float32ToInt16Chunk(input);
  assert.equal(chunk.length, 5);
  assert.equal(chunk[0], -32768);
  assert.equal(chunk[2], 0);
  assert.equal(chunk[4], 32767);
  const b64 = int16ToBase64(chunk);
  assert.ok(b64.length > 0);
});

test('WP3: POST /api/stt returns honest 503 NO_KEY when SARVAM_API_KEY is unset', async () => {
  const prev = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  const server = http.createServer(async (req, res) => {
    if ((req.url ?? '/').startsWith('/api/stt') && req.method === 'POST') return handleStt(req, res);
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/stt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: Buffer.from('abc').toString('base64') }),
    });
    assert.equal(res.status, 503);
    const json = (await res.json()) as { error: string };
    assert.equal(json.error, 'NO_KEY');
  } finally {
    if (prev !== undefined) process.env.SARVAM_API_KEY = prev;
    await new Promise<void>((r) => server.close(() => r()));
  }
});
