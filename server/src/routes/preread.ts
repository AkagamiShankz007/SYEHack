import type { IncomingMessage, ServerResponse } from 'node:http';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { lineStore } from '../core/lineStore.ts';
import { scorePrereadPrediction } from '../core/preread.ts';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

/** POST /api/preread (F20 — pre-read diagnostic scored via /api/mark) */
export async function handlePreread(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let rawBody: unknown;
  try {
    rawBody = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  if (!rawBody || typeof rawBody !== 'object') {
    sendJson(res, 400, { error: 'Request body must be a JSON object' });
    return;
  }

  const body = rawBody as Record<string, unknown>;
  const bookId = typeof body.bookId === 'string' && body.bookId.trim() ? body.bookId.trim() : '';
  const prediction = typeof body.prediction === 'string' ? body.prediction.trim() : '';
  if (!bookId || !prediction) {
    sendJson(res, 400, { error: 'bookId and prediction are required' });
    return;
  }

  const lines =
    lineStore.get(bookId)?.lines ?? (bookId === FIXTURE_BOOK_ID ? FIXTURE_LINES : undefined);
  if (!lines) {
    sendJson(res, 404, { error: `Unknown bookId: ${bookId}` });
    return;
  }

  const result = await scorePrereadPrediction({
    bookId,
    lines,
    prediction,
    question: typeof body.question === 'string' ? body.question : undefined,
  });
  sendJson(res, 200, result);
}
