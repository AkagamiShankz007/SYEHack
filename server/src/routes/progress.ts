import type { IncomingMessage, ServerResponse } from 'node:http';
import { scheduleNextReview } from '../core/schedule.ts';

interface ModuleCompletion {
  moduleId: string;
  reviewCount: number;
  lastCompletedAt: string;
  nextReviewAt: string;
}

const progressByDevice = new Map<string, Map<string, ModuleCompletion>>();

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

/** GET/POST /api/progress — record module completions and return scheduled review dates. */
export async function handleProgress(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (method === 'GET') {
    const deviceId = (url.searchParams.get('deviceId') ?? 'default').trim() || 'default';
    const map = progressByDevice.get(deviceId);
    const items = map ? [...map.values()] : [];
    sendJson(res, 200, { deviceId, completions: items, totalCompleted: items.length });
    return;
  }

  if (method === 'POST') {
    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON body' });
      return;
    }

    const deviceId =
      typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : 'default';
    const moduleId = typeof body.moduleId === 'string' ? body.moduleId.trim() : '';
    if (!moduleId) {
      sendJson(res, 400, { error: 'Field "moduleId" is required' });
      return;
    }

    let map = progressByDevice.get(deviceId);
    if (!map) {
      map = new Map();
      progressByDevice.set(deviceId, map);
    }

    const existing = map.get(moduleId);
    const reviewCount = existing ? existing.reviewCount + 1 : 0;
    const now = new Date();
    const entry: ModuleCompletion = {
      moduleId,
      reviewCount,
      lastCompletedAt: now.toISOString(),
      nextReviewAt: scheduleNextReview(reviewCount, now).toISOString(),
    };
    map.set(moduleId, entry);
    sendJson(res, 200, { deviceId, entry, totalCompleted: map.size });
    return;
  }

  sendJson(res, 405, { error: `Method not allowed: ${method}` });
}
