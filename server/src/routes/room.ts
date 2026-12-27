import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createRecallRoom,
  getRecallRoom,
  joinRecallRoom,
  recordRoomTurn,
} from '../core/room.ts';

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

/**
 * F40 — 2-player cross-lingual recall room endpoints:
 * - POST /api/room (action: "create" | "join" | "turn")
 * - GET  /api/room/:roomId
 */
export async function handleRoom(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';

  if (method === 'GET') {
    const roomId = decodeURIComponent(url.pathname.split('/')[3] ?? '');
    const room = getRecallRoom(roomId);
    if (!room) {
      sendJson(res, 404, { error: `Room not found: ${roomId}` });
      return;
    }
    sendJson(res, 200, room);
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/room or GET /api/room/:roomId' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : 'create';
    if (action === 'create') {
      const bookId = typeof body.bookId === 'string' ? body.bookId : '';
      if (!bookId) {
        sendJson(res, 400, { error: 'Field "bookId" is required.' });
        return;
      }
      const room = createRecallRoom({
        bookId,
        hostName: typeof body.name === 'string' ? body.name : 'Reader 1',
        hostLang: typeof body.lang === 'string' ? body.lang : 'en',
      });
      sendJson(res, 201, room);
      return;
    }
    if (action === 'join') {
      const roomId = typeof body.roomId === 'string' ? body.roomId : '';
      const room = joinRecallRoom({
        roomId,
        guestName: typeof body.name === 'string' ? body.name : 'Reader 2',
        guestLang: typeof body.lang === 'string' ? body.lang : 'hi',
      });
      sendJson(res, 200, room);
      return;
    }
    if (action === 'turn') {
      const roomId = typeof body.roomId === 'string' ? body.roomId : '';
      const playerId = typeof body.playerId === 'string' ? body.playerId : 'p1';
      const lineId = typeof body.lineId === 'string' ? body.lineId : '';
      const label = (body.label === 'ink' || body.label === 'amber' ? body.label : 'null');
      const room = recordRoomTurn({ roomId, playerId, lineId, label });
      sendJson(res, 200, room);
      return;
    }
    sendJson(res, 400, { error: `Unknown room action: ${action}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Room error';
    sendJson(res, 400, { error: message });
  }
}
