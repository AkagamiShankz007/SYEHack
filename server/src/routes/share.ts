import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HabitState, MarkResult, SessionEvent } from '../../../packages/contracts/index.ts';
import {
  FIXTURE_BOOK_ID,
  FIXTURE_HABIT_STATE,
  FIXTURE_MARKS,
  FIXTURE_SESSION_EVENTS,
} from '../../../packages/fixtures/index.ts';
import { buildHighlightReel } from '../core/highlightReel.ts';
import { runRedTeamSuite } from '../core/redteam.ts';
import { generateMemoryFingerprintCard } from '../core/shareCard.ts';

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

/** POST /api/share/card — F39 (1080x1350 Memory Fingerprint) + F49 (20s highlight reel). */
export async function handlePostShareCard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const body = await readJsonBody(req);
    const bookId = typeof body.bookId === 'string' && body.bookId ? body.bookId : FIXTURE_BOOK_ID;
    const marks = Array.isArray(body.marks) ? (body.marks as MarkResult[]) : FIXTURE_MARKS;
    const habit = (body.habit as HabitState | undefined) ?? FIXTURE_HABIT_STATE;
    const events = Array.isArray(body.events) ? (body.events as SessionEvent[]) : FIXTURE_SESSION_EVENTS;

    const card = generateMemoryFingerprintCard({ bookId, marks, habit });
    const reel = buildHighlightReel(events, bookId, card.honestAccuracyPct);
    sendJson(res, 200, { card, reel });
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
  }
}

/** GET /api/redteam — F44 (24 injection/gaming cases, live pass/fail). */
export async function handleGetRedteam(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  const report = runRedTeamSuite();
  sendJson(res, 200, report);
}
