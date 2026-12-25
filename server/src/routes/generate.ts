import type { IncomingMessage, ServerResponse } from 'node:http';

/** POST /api/generate — generate 8–15 ideas, summary, and 3-card quiz per module via Sarvam 105B (cached in Postgres). */
export async function handleGenerate(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.writeHead(501, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not implemented: /api/generate' }));
}
