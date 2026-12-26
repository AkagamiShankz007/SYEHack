import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  IntakeError,
  getIntakeStatus,
  ingestDocument,
  type IntakeRequest,
} from '../core/intake.ts';
import { lineStore } from '../core/lineStore.ts';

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
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new IntakeError('INVALID_JSON', 'Request body must be a JSON object.', 400);
  }
  return parsed as Record<string, unknown>;
}

/**
 * POST /api/intake — lossless ingest for paste, files (TXT/MD/RTF/EPUB/DOCX/PDF/DOC/AZW3/AZW/MOBI),
 * URL/arXiv (no paywalled scraping), Kindle My Clippings.txt, and curated books.
 * GET  /api/intake/books — list stored books and metadata.
 * GET  /api/intake/:id/status — retrieve job status by intake job ID.
 */
export async function handleIngest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';

  if (method === 'GET' && url.pathname === '/api/intake/books') {
    const books = lineStore.list().map((b) => ({
      bookId: b.bookId,
      title: b.title,
      author: b.author,
      source: b.source,
      format: b.format,
      lang: b.lang,
      contentHash: b.contentHash,
      lineCount: b.lines.length,
      byteLength: b.byteLength,
      createdAt: b.createdAt,
    }));
    sendJson(res, 200, { books });
    return;
  }

  const bookMatch = url.pathname.match(/^\/api\/intake\/books\/([^/]+)$/);
  if (method === 'GET' && bookMatch) {
    const bookId = decodeURIComponent(bookMatch[1]);
    const book = lineStore.get(bookId);
    if (!book) {
      sendJson(res, 404, { error: `Book not found: ${bookId}` });
      return;
    }
    sendJson(res, 200, {
      bookId: book.bookId,
      title: book.title,
      author: book.author,
      source: book.source,
      format: book.format,
      lang: book.lang,
      contentHash: book.contentHash,
      lineCount: book.lines.length,
      lines: book.lines,
    });
    return;
  }

  const statusMatch = url.pathname.match(/^\/api\/intake\/([^/]+)\/status$/);
  if (method === 'GET' && statusMatch) {
    const jobId = decodeURIComponent(statusMatch[1]);
    const status = getIntakeStatus(jobId);
    if (!status) {
      sendJson(res, 404, { error: `Intake job not found: ${jobId}` });
      return;
    }
    sendJson(res, 200, status);
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: `Method not allowed: ${method}` });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const result = await ingestDocument(body as unknown as IntakeRequest);
    sendJson(res, 201, {
      ...result.job,
      lines: result.book.lines,
    });
  } catch (err) {
    if (err instanceof IntakeError) {
      sendJson(res, err.status, {
        status: 'failed',
        errorCode: err.code,
        error: err.message,
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected intake error';
    sendJson(res, 400, { status: 'failed', errorCode: 'BAD_REQUEST', error: message });
  }
}
