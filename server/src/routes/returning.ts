import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MarkResult } from '../../../packages/contracts/index.ts';
import {
  applyReturningMarks,
  blankLinesForRecall,
  getReturningSnapshot,
} from '../core/returning.ts';
import type { SaarasWordTiming } from '../sarvam/stt.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

/**
 * F12 returning-page endpoints:
 * - GET  /api/returning/:sessionId
 * - POST /api/returning/blank
 * - POST /api/returning/apply
 */
export async function handleReturning(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';

  if (method === 'GET') {
    const sessionId = decodeURIComponent(url.pathname.split('/')[3] ?? '');
    const snap = getReturningSnapshot(sessionId);
    if (!snap) {
      sendJson(res, 404, { error: `Returning state not found for session: ${sessionId}` });
      return;
    }
    sendJson(res, 200, snap);
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: `Method not allowed: ${method}` });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const bookId = typeof body.bookId === 'string' ? body.bookId.trim() : '';
    if (!sessionId || !bookId) {
      sendJson(res, 400, { error: 'Fields "sessionId" and "bookId" are required.' });
      return;
    }

    if (url.pathname === '/api/returning/blank') {
      const lineIds = Array.isArray(body.lineIds) ? (body.lineIds as string[]) : undefined;
      const dueAtByLineId =
        body.dueAtByLineId && typeof body.dueAtByLineId === 'object'
          ? (body.dueAtByLineId as Record<string, string>)
          : undefined;
      const snap = blankLinesForRecall({ sessionId, bookId, lineIds, dueAtByLineId });
      sendJson(res, 200, snap);
      return;
    }

    if (url.pathname === '/api/returning/apply') {
      const marks = Array.isArray(body.marks) ? (body.marks as MarkResult[]) : [];
      const words = Array.isArray(body.words) ? (body.words as SaarasWordTiming[]) : undefined;
      const dueAtByLineId =
        body.dueAtByLineId && typeof body.dueAtByLineId === 'object'
          ? (body.dueAtByLineId as Record<string, string>)
          : undefined;
      const snap = applyReturningMarks({ sessionId, bookId, marks, words, dueAtByLineId });
      sendJson(res, 200, snap);
      return;
    }

    sendJson(res, 404, { error: `Unknown returning route: ${url.pathname}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Returning page request failed';
    sendJson(res, 400, { error: message });
  }
}
