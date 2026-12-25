import type { IncomingMessage, ServerResponse } from 'node:http';

/** POST /api/audio — translate via Mayura if needed, synthesize speech via Bulbul v4 Flash, and cache output. */
export async function handleAudio(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.writeHead(501, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not implemented: /api/audio' }));
}
