import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRegisteredBook, listRegisteredBooks } from '../core/sampleBooks.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers.Vary = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

export function handleListBooks(_req: IncomingMessage, res: ServerResponse): void {
  const books = listRegisteredBooks();
  sendJson(res, 200, { books });
}

export function handleGetBook(_req: IncomingMessage, res: ServerResponse, bookId: string): void {
  const decodedId = decodeURIComponent(bookId).trim();
  if (!decodedId) {
    sendJson(res, 400, { error: 'Missing bookId' });
    return;
  }
  const book = getRegisteredBook(decodedId);
  if (!book) {
    sendJson(res, 404, { error: `Unknown bookId: ${decodedId}` });
    return;
  }
  sendJson(res, 200, book);
}
