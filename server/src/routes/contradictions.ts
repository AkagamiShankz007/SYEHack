import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { detectCrossChapterContradictions } from '../core/contradictions.ts';
import { lineStore } from '../core/lineStore.ts';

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

/** POST /api/contradictions (F24 — cross-chapter contradiction detector) */
export async function handleContradictions(req: IncomingMessage, res: ServerResponse): Promise<void> {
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
  if (!bookId) {
    sendJson(res, 400, { error: 'bookId must be a non-empty string' });
    return;
  }

  let lines: BookLine[] | undefined;
  if (Array.isArray(body.lines) && body.lines.length > 0) {
    lines = body.lines as BookLine[];
  } else {
    lines = lineStore.get(bookId)?.lines ?? (bookId === FIXTURE_BOOK_ID ? FIXTURE_LINES : undefined);
  }

  if (!lines) {
    sendJson(res, 404, { error: `Unknown bookId: ${bookId}` });
    return;
  }

  const contradictions = detectCrossChapterContradictions(bookId, lines);
  sendJson(res, 200, {
    bookId,
    count: contradictions.length,
    contradictions,
  });
}
