import type { IncomingMessage, ServerResponse } from 'node:http';
import { generateLie, verifyLieCorrection, type Lie } from '../core/lie.ts';
import { getRegisteredBook } from '../core/sampleBooks.ts';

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
  return JSON.parse(raw) as Record<string, unknown>;
}

const activeLies = new Map<string, Lie>();

export async function handleGenerateLie(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const bookId = typeof body.bookId === 'string' ? body.bookId.trim() : '';
    const sectionId = typeof body.sectionId === 'string' ? body.sectionId.trim() : '';
    const forceFresh = Boolean(body.fresh);

    const book = getRegisteredBook(bookId);
    if (!book) {
      sendJson(res, 404, { error: `Unknown bookId: ${bookId}` });
      return;
    }
    const section = book.sections.find((s) => s.id === sectionId) ?? book.sections[0];
    if (!section) {
      sendJson(res, 404, { error: 'No sections available' });
      return;
    }

    const sectionText = section.lines.map((l) => l.text).join(' ');
    const istDay = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const cacheKey = `${book.bookId}:${section.id}:${istDay}`;

    const lie = await generateLie(cacheKey, sectionText, { forceFresh });
    if (!lie) {
      sendJson(res, 422, { error: 'No lie for this section — try another.' });
      return;
    }
    activeLies.set(`${book.bookId}:${section.id}`, lie);

    sendJson(res, 200, {
      bookId: book.bookId,
      sectionId: section.id,
      sectionTitle: section.title,
      summary: lie.summary,
      source: lie.source,
      requestId: lie.requestId,
    });
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request' });
  }
}

export async function handleVerifyLie(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const bookId = typeof body.bookId === 'string' ? body.bookId.trim() : '';
    const sectionId = typeof body.sectionId === 'string' ? body.sectionId.trim() : '';
    const correction = typeof body.correction === 'string' ? body.correction.trim() : '';
    const giveUp = Boolean(body.giveUp);

    const book = getRegisteredBook(bookId);
    if (!book) {
      sendJson(res, 404, { error: `Unknown bookId: ${bookId}` });
      return;
    }
    const section = book.sections.find((s) => s.id === sectionId) ?? book.sections[0];
    const lie = section ? activeLies.get(`${book.bookId}:${section.id}`) : undefined;
    if (!section || !lie) {
      sendJson(res, 404, { error: 'No active lie found for this section.' });
      return;
    }

    const sectionText = section.lines.map((l) => l.text).join(' ');
    const result = await verifyLieCorrection(sectionText, lie, correction, giveUp);
    sendJson(res, 200, result);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request' });
  }
}
