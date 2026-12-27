import type { IncomingMessage, ServerResponse } from 'node:http';
import { classifyDistortion } from '../core/distortion.ts';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

/** POST /api/classify (F19 — 6-class distortion taxonomy classifier) */
export async function handleClassify(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let rawBody: unknown;
  try {
    rawBody = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  if (!rawBody || typeof rawBody !== 'object') {
    sendJson(res, 400, { error: 'Request body must be a JSON object' });
    return;
  }

  const body = rawBody as Record<string, unknown>;
  const bookSays = typeof body.bookSays === 'string' ? body.bookSays.trim() : '';
  const youSaid = typeof body.youSaid === 'string' ? body.youSaid : '';
  const audioSliceUrl = typeof body.audioSliceUrl === 'string' ? body.audioSliceUrl : undefined;

  if (!bookSays) {
    sendJson(res, 400, { error: 'bookSays must be a non-empty string' });
    return;
  }

  sendJson(res, 200, classifyDistortion(bookSays, youSaid, audioSliceUrl));
}
