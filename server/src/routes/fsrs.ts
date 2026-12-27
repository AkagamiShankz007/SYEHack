import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  computeHesitation,
  countDueLines,
  scheduleLine,
  type FsrsLineState,
  type WordTimingSample,
} from '../core/fsrs.ts';

// In-memory FSRS store keyed by deviceId -> lineId -> FsrsLineState.
const fsrsStore = new Map<string, Map<string, FsrsLineState>>();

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

/** POST /api/fsrs/refresh (F17 — acoustic-weighted scheduling + due counts) */
export async function handleFsrsRefresh(req: IncomingMessage, res: ServerResponse): Promise<void> {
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
  const deviceId = typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : 'anonymous';
  const reviews = Array.isArray(body.reviews) ? body.reviews : [];

  let deviceMap = fsrsStore.get(deviceId);
  if (!deviceMap) {
    deviceMap = new Map<string, FsrsLineState>();
    fsrsStore.set(deviceId, deviceMap);
  }

  const updated: FsrsLineState[] = [];
  for (const item of reviews) {
    if (!item || typeof item !== 'object') continue;
    const rev = item as Record<string, unknown>;
    if (typeof rev.lineId !== 'string' || !rev.lineId.trim()) continue;
    const lineId = rev.lineId.trim();
    const recalled = Boolean(rev.recalled);

    let hesit = typeof rev.hesit === 'number' && Number.isFinite(rev.hesit) ? rev.hesit : 0;
    if (Array.isArray(rev.wordTimings) && rev.wordTimings.length > 0) {
      const timings = rev.wordTimings as WordTimingSample[];
      const expected = typeof rev.expectedWordCount === 'number' ? rev.expectedWordCount : undefined;
      hesit = computeHesitation(timings, expected).hesit;
    }

    const next = scheduleLine({
      lineId,
      prev: deviceMap.get(lineId),
      recalled,
      hesit,
      nowIso: typeof rev.nowIso === 'string' ? rev.nowIso : undefined,
    });
    deviceMap.set(lineId, next);
    updated.push(next);
  }

  const allStates = [...deviceMap.values()];
  sendJson(res, 200, {
    deviceId,
    updated,
    dueLines: countDueLines(allStates),
    totalTracked: allStates.length,
  });
}

export function clearFsrsStore(): void {
  fsrsStore.clear();
}
