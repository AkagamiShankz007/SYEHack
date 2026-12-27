import type { IncomingMessage, ServerResponse } from 'node:http';
import { lineStore } from '../core/lineStore.ts';
import { getReturningSnapshot } from '../core/returning.ts';
import { sessionManager } from '../core/session.ts';

/**
 * F52 — GET /api/export/:sessionId
 * Downloadable JSON bundle of session events, line states, marks, and book metadata.
 */
export async function handleExport(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const sessionId = decodeURIComponent(url.pathname.split('/')[3] ?? '');
  const session = sessionManager.get(sessionId);
  if (!session) {
    res.writeHead(404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ error: `Session not found: ${sessionId}` }));
    return;
  }

  const book = lineStore.get(session.bookId);
  const returning = getReturningSnapshot(sessionId) ?? null;
  const payload = {
    exportedAt: new Date().toISOString(),
    session,
    book: book
      ? {
          bookId: book.bookId,
          title: book.title,
          author: book.author,
          lang: book.lang,
          contentHash: book.contentHash,
          lineCount: book.lines.length,
        }
      : null,
    returning,
  };

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Content-Disposition': `attachment; filename="kitaab-band-${sessionId}.json"`,
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(payload, null, 2));
}
