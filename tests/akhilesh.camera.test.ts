import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  capturePageToLines,
  clearLiveCaptureSessions,
  startLiveCaptureSession,
  stopLiveCaptureSession,
  submitLiveCaptureFrame,
} from '../server/src/core/camera.ts';
import { lineStore } from '../server/src/core/lineStore.ts';
import { handleCapturePhoto, handleLiveCapture } from '../server/src/routes/camera.ts';
import {
  SARVAM_DOC_AI_PARSE_URL,
  extractTextFromResults,
  parseDocumentImage,
} from '../server/src/sarvam/docai.ts';

test('F7: extractTextFromResults handles official Sarvam documents[].pages[].blocks[] schema', () => {
  const payload = {
    job_id: 'job-123',
    status: 'completed',
    documents: [
      {
        filename: 'page.jpg',
        pages: [
          {
            page_num: 1,
            blocks: [
              { reading_order: 2, text: 'Second paragraph.' },
              { reading_order: 0, text: '<no_text>' },
              { reading_order: 1, text: 'First paragraph.' },
            ],
          },
        ],
      },
    ],
  };
  assert.equal(extractTextFromResults(payload), 'First paragraph.\nSecond paragraph.');
});

test('F7: clean and skewed page fixtures segment cleanly and flag skew honestly', async () => {
  lineStore.clear();
  const clean = await capturePageToLines({ fixtureId: 'clean-page' });
  assert.equal(clean.source, 'fixture');
  assert.equal(clean.quality, 'clean');
  assert.equal(clean.warnings.length, 0);
  assert.equal(clean.segmentedLines.length, 4);

  const skewed = await capturePageToLines({ fixtureId: 'skewed-page' });
  assert.equal(skewed.source, 'fixture');
  assert.equal(skewed.quality, 'skewed');
  assert.ok(skewed.warnings.some((w) => /skew/i.test(w)));
});

test('F7: Sarvam Document AI adapter calls official endpoint and fails honestly without key', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    await assert.rejects(() => parseDocumentImage(Buffer.from('jpg')), /SARVAM_API_KEY/);
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }

  const prevFetch = globalThis.fetch;
  process.env.SARVAM_API_KEY = 'test-docai-key';
  let calledUrl = '';
  let sentKey: string | null = null;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calledUrl = typeof input === 'string' ? input : input.toString();
    sentKey = new Headers(init?.headers).get('api-subscription-key');
    return new Response(JSON.stringify({ markdown: 'Captured line one.\nCaptured line two.' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const out = await parseDocumentImage(Buffer.from('FAKEJPG'), 'page.jpg', 'image/jpeg');
    assert.equal(calledUrl, SARVAM_DOC_AI_PARSE_URL);
    assert.equal(sentKey, 'test-docai-key');
    assert.equal(out, 'Captured line one.\nCaptured line two.');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    else delete process.env.SARVAM_API_KEY;
  }
});

test('F8: live capture session deduplicates exact and near-identical frames', () => {
  clearLiveCaptureSessions();
  const live = startLiveCaptureSession({ title: 'Live Test' });

  const f1 = submitLiveCaptureFrame(
    live.id,
    'The brass bell rang once as the heavy wooden door swung open.',
  );
  assert.equal(f1.accepted, true);
  assert.equal(f1.newLinesAdded, 1);

  const dup = submitLiveCaptureFrame(
    live.id,
    'The brass bell rang once as the heavy wooden door swung open.',
  );
  assert.equal(dup.accepted, false);
  assert.equal(dup.reason, 'duplicate-hash');

  const near = submitLiveCaptureFrame(
    live.id,
    'The brass bell rang once as the heavy wooden door swung open!',
  );
  assert.equal(near.accepted, false);
  assert.ok(near.reason === 'duplicate-hash' || near.reason === 'near-identical-frame');

  const fresh = submitLiveCaptureFrame(
    live.id,
    'A lantern flickered softly across the dusty counter beside the window.',
  );
  assert.equal(fresh.accepted, true);
  assert.equal(fresh.totalLines, 2);

  const stopped = stopLiveCaptureSession(live.id);
  assert.equal(stopped?.active, false);
  const afterStop = submitLiveCaptureFrame(live.id, 'Another line after stop.');
  assert.equal(afterStop.reason, 'stopped');
});

test('F7 & F8: /api/capture/photo and /api/capture/live round-trip over HTTP', async () => {
  lineStore.clear();
  clearLiveCaptureSessions();

  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/capture/photo')) return handleCapturePhoto(req, res);
    if (url.startsWith('/api/capture/live')) return handleLiveCapture(req, res);
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const photoRes = await fetch(`${baseUrl}/api/capture/photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fixtureId: 'clean-page' }),
    });
    assert.equal(photoRes.status, 201);
    const photo = (await photoRes.json()) as { lineCount: number; quality: string };
    assert.equal(photo.lineCount, 4);
    assert.equal(photo.quality, 'clean');

    const startRes = await fetch(`${baseUrl}/api/capture/live`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', title: 'HTTP Live' }),
    });
    assert.equal(startRes.status, 201);
    const started = (await startRes.json()) as { id: string };

    const frameRes = await fetch(`${baseUrl}/api/capture/live`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'frame', liveId: started.id, text: 'Unique scanned line.' }),
    });
    assert.equal(frameRes.status, 200);
    const frame = (await frameRes.json()) as { accepted: boolean };
    assert.equal(frame.accepted, true);

    const statusRes = await fetch(`${baseUrl}/api/capture/live/${started.id}`);
    assert.equal(statusRes.status, 200);
    const status = (await statusRes.json()) as { lineCount: number };
    assert.equal(status.lineCount, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
