import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MarkResult } from '../../../packages/contracts/index.ts';
import { overruleLedger, type OverruleResolution } from '../core/overruleLedger.ts';

const VALID_LABELS = new Set<MarkResult['label']>(['ink', 'amber', 'null']);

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

/** GET /api/overrules?bookId=... (F14) */
export async function handleGetOverrules(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const bookId = url.searchParams.get('bookId') ?? undefined;
  sendJson(res, 200, {
    entries: overruleLedger.list(bookId),
    stats: overruleLedger.stats(bookId),
  });
}

/** POST /api/overrules (F14) */
export async function handlePostOverrule(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { error: 'Request body must be a JSON object' });
    return;
  }

  const obj = body as Record<string, unknown>;
  if (typeof obj.bookId !== 'string' || !obj.bookId.trim()) {
    sendJson(res, 400, { error: 'bookId must be a non-empty string' });
    return;
  }
  if (typeof obj.lineId !== 'string' || !obj.lineId.trim()) {
    sendJson(res, 400, { error: 'lineId must be a non-empty string' });
    return;
  }
  if (typeof obj.originalProb !== 'number' || !Number.isFinite(obj.originalProb) || obj.originalProb < 0 || obj.originalProb > 1) {
    sendJson(res, 400, { error: 'originalProb must be a number in [0, 1]' });
    return;
  }
  if (typeof obj.originalLabel !== 'string' || !VALID_LABELS.has(obj.originalLabel as MarkResult['label'])) {
    sendJson(res, 400, { error: 'originalLabel must be ink, amber, or null' });
    return;
  }
  if (typeof obj.newLabel !== 'string' || !VALID_LABELS.has(obj.newLabel as OverruleResolution)) {
    sendJson(res, 400, { error: 'newLabel must be ink, amber, or null' });
    return;
  }

  const entry = overruleLedger.record({
    bookId: obj.bookId,
    lineId: obj.lineId,
    originalProb: obj.originalProb,
    originalLabel: obj.originalLabel as MarkResult['label'],
    newLabel: obj.newLabel as OverruleResolution,
    reason: typeof obj.reason === 'string' ? obj.reason : undefined,
  });

  sendJson(res, 201, {
    entry,
    stats: overruleLedger.stats(entry.bookId),
  });
}
