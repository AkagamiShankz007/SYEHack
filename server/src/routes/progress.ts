import type { IncomingMessage, ServerResponse } from 'node:http';

/** GET/POST /api/progress — record module completions, compute streak rules, and schedule FSRS review dates. */
export async function handleProgress(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.writeHead(501, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not implemented: /api/progress' }));
}
