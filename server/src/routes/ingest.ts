import type { IncomingMessage, ServerResponse } from 'node:http';

/** POST /api/ingest — clean pasted text or OCR page photos via Document AI Parse, then split into 200–300 word modules. */
export async function handleIngest(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.writeHead(501, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not implemented: /api/ingest' }));
}
