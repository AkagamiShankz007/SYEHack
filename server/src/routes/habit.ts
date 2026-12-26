import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HabitState } from '../../../packages/contracts/index.ts';
import { applyHabitClaim, applyStreakRepair, createInitialHabitState } from '../core/habit.ts';

// In-memory store for Day 1; Postgres persistence wires in via db/queries.ts.
const habitStore = new Map<string, HabitState>();

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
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

/** GET /api/habit?deviceId=... */
export async function handleGetHabit(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const deviceId = url.searchParams.get('deviceId') ?? 'anonymous';
  const state = habitStore.get(deviceId) ?? createInitialHabitState(0);
  habitStore.set(deviceId, state);
  sendJson(res, 200, state);
}

/** POST /api/habit/claim */
export async function handleClaimHabit(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const deviceId = typeof body.deviceId === 'string' && body.deviceId ? body.deviceId : 'anonymous';
    const current = habitStore.get(deviceId) ?? createInitialHabitState(0);
    const updated = applyHabitClaim(current);
    habitStore.set(deviceId, updated);
    sendJson(res, 200, updated);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
  }
}

/** POST /api/habit/repair (F33: 90s micro-sprint streak repair) */
export async function handleRepairHabit(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const deviceId = typeof body.deviceId === 'string' && body.deviceId ? body.deviceId : 'anonymous';
    const elapsedSeconds = Number(body.elapsedSeconds ?? 0);
    const current = habitStore.get(deviceId) ?? createInitialHabitState(0);
    const updated = applyStreakRepair(current, elapsedSeconds);
    habitStore.set(deviceId, updated);
    sendJson(res, 200, updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid repair request';
    sendJson(res, 400, { error: message });
  }
}
