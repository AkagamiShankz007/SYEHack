import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { lineStore } from '../core/lineStore.ts';
import { markLines, validateMarkRequest } from '../core/marking.ts';
import { markQueue } from '../core/markQueue.ts';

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
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers.Vary = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function resolveBookLines(bookId: string): BookLine[] | null {
  const stored = lineStore.get(bookId);
  if (stored) return stored.lines;
  return null;
}

/**
 * POST /api/mark
 * Validates MarkRequest, resolves lines from lineStore, and runs through MarkPriorityQueue (<= 3 in flight).
 * Never trusts client-asserted priority headers.
 */
export async function handleMark(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let rawBody: unknown;
  try {
    rawBody = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  const parsed = validateMarkRequest(rawBody);
  if (!parsed.ok) {
    sendJson(res, 400, { error: parsed.error });
    return;
  }

  const lines = resolveBookLines(parsed.value.bookId);
  if (!lines) {
    sendJson(res, 404, { error: `Unknown bookId: ${parsed.value.bookId}` });
    return;
  }

  const lineIdSet = new Set(lines.map((l) => l.id));
  const missingIds = parsed.value.lineIds.filter((id) => !lineIdSet.has(id));
  if (missingIds.length === parsed.value.lineIds.length) {
    sendJson(res, 404, { error: 'None of the requested lineIds were found in book', missingIds });
    return;
  }

  try {
    const output = await markQueue.enqueue(() => markLines(parsed.value, lines), 'normal');

    if (output.mode === 'judge-unavailable') {
      sendJson(res, 503, {
        status: 'unavailable',
        reason: output.reason ?? 'no_key',
        mode: output.mode,
      });
      return;
    }

    sendJson(res, 200, {
      attemptId: output.attemptId,
      results: output.results,
      summary: output.summary,
      mode: output.mode,
      ...(output.mishearings ? { mishearings: output.mishearings } : {}),
      queue: {
        depth: markQueue.depth,
        activeCount: markQueue.activeCount,
      },
      ...(missingIds.length > 0 ? { missingIds } : {}),
    });
  } catch {
    sendJson(res, 502, { error: 'Marking engine failed unexpectedly' });
  }
}
