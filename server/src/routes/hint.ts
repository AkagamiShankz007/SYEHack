import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveVisualHint } from '../core/visualHint.ts';
import { validateHintRequest } from '../core/whisperHint.ts';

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

/** POST /api/hint (F22 — stall >= 5000 ms) */
export async function handleHint(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let rawBody: unknown;
  try {
    rawBody = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  const parsed = validateHintRequest(rawBody);
  if (!parsed.ok) {
    sendJson(res, 400, { error: parsed.error });
    return;
  }

  const result = await resolveVisualHint(parsed.value);
  sendJson(res, 200, result);
}
