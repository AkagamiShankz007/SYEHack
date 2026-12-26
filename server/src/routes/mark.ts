import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { lineStore } from '../core/lineStore.ts';
import { markLines, validateMarkRequest } from '../core/marking.ts';
import { markQueue, type QueuePriority } from '../core/markQueue.ts';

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

function resolveBookLines(bookId: string): BookLine[] | null {
  const stored = lineStore.get(bookId);
  if (stored) return stored.lines;
  if (bookId === FIXTURE_BOOK_ID) return FIXTURE_LINES;
  return null;
}

function resolvePriority(req: IncomingMessage, rawBody: unknown): QueuePriority {
  const headerLane = req.headers['x-lane'];
  if (typeof headerLane === 'string' && headerLane.toLowerCase() === 'demo') {
    return 'demo';
  }
  if (rawBody && typeof rawBody === 'object' && (rawBody as Record<string, unknown>).priority === 'demo') {
    return 'demo';
  }
  return 'normal';
}

/**
 * POST /api/mark (F2)
 * Validates MarkRequest, resolves lines from Akhilesh's lineStore (or fixture pack),
 * and executes through MarkPriorityQueue (<= 3 in flight, demo-lane priority).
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

  const priority = resolvePriority(req, rawBody);

  try {
    const output = await markQueue.enqueue(
      () => markLines(parsed.value, lines),
      priority,
    );

    sendJson(res, 200, {
      results: output.results,
      summary: output.summary,
      mode: output.mode,
      queue: {
        depth: markQueue.depth,
        activeCount: markQueue.activeCount,
        priority,
      },
      ...(missingIds.length > 0 ? { missingIds } : {}),
    });
  } catch {
    sendJson(res, 502, { error: 'Marking engine failed unexpectedly' });
  }
}
