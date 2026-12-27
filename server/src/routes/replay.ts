import type { IncomingMessage, ServerResponse } from 'node:http';
import { runDeterministicReplay, type ReplayTurn } from '../core/replay.ts';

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
  return JSON.parse(raw) as Record<string, unknown>;
}

/** POST /api/replay — verify byte-identical deterministic marks across N runs (F29). */
export async function handleReplay(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET') !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/replay' });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const turns = Array.isArray(body.turns) ? (body.turns as ReplayTurn[]) : [];
    if (turns.length === 0) {
      sendJson(res, 400, { error: 'Field "turns" must be a non-empty array.' });
      return;
    }
    const runs = typeof body.runs === 'number' ? body.runs : 3;
    const report = runDeterministicReplay(turns, runs);
    sendJson(res, 200, report);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Replay harness failed';
    sendJson(res, 400, { error: message });
  }
}
