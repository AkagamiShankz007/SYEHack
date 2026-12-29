import type { IncomingMessage, ServerResponse } from 'node:http';
import { metrics } from '../core/metrics.ts';
import { sessionManager } from '../core/session.ts';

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

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

/** POST /api/session — create a reading/recall session for a bookId. */
export async function handleCreateSession(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const bookId = typeof body.bookId === 'string' ? body.bookId.trim() : '';
    if (!bookId) {
      sendJson(res, 400, { error: 'bookId is required' });
      return;
    }
    const lang = typeof body.lang === 'string' ? body.lang : 'en';
    const sectionId = typeof body.sectionId === 'string' ? body.sectionId.trim() : undefined;
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : undefined;
    const demoLane = Boolean(body.demoLane);
    const session = sessionManager.create({ bookId, sectionId, deviceId, lang, demoLane });
    sendJson(res, 201, {
      id: session.id,
      sessionId: session.id,
      token: session.token,
      bookId: session.bookId,
      sectionId: session.sectionId,
      lang: session.lang,
      demoLane: session.demoLane,
      wsPath: `/session/${session.id}`,
      lineCount: Object.keys(session.lineStates).length,
      events: session.events,
      createdAt: session.createdAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON request';
    sendJson(res, 400, { error: message });
  }
}

/** GET /api/session/:id — fetch session state and replayable events since ?since=<ts>. */
export async function handleGetSession(
  req: IncomingMessage,
  res: ServerResponse,
  sessionId: string,
): Promise<void> {
  const session = sessionManager.get(sessionId);
  if (!session) {
    sendJson(res, 404, { error: `Session not found: ${sessionId}` });
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const sinceRaw = Number(url.searchParams.get('since') ?? 0);
  const sinceTs = Number.isFinite(sinceRaw) ? sinceRaw : 0;
  sendJson(res, 200, {
    id: session.id,
    bookId: session.bookId,
    lang: session.lang,
    demoLane: session.demoLane,
    lineStates: session.lineStates,
    events: sessionManager.eventsSince(sessionId, sinceTs),
    updatedAt: session.updatedAt,
  });
}

/** GET /api/metrics — live observability snapshot for Ops dashboard. */
export async function handleGetMetrics(
  _req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  sendJson(res, 200, metrics.snapshot());
}
