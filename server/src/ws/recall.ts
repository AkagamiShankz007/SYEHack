import type { WebSocket, WebSocketServer } from 'ws';
import type { SessionEvent } from '../../../packages/contracts/index.ts';
import { metrics } from '../core/metrics.ts';
import { EVENT_SCHEMA_VERSION, sessionManager } from '../core/session.ts';

function extractSessionId(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const match = parsed.pathname.match(/^\/session\/([^/]+)$/);
    if (match) return decodeURIComponent(match[1]);
    return parsed.searchParams.get('sessionId');
  } catch {
    return null;
  }
}

function extractSinceTs(rawUrl: string | undefined): number {
  if (!rawUrl) return 0;
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const raw = Number(parsed.searchParams.get('since') ?? 0);
    return Number.isFinite(raw) ? raw : 0;
  } catch {
    return 0;
  }
}

function sendSafe(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/**
 * Session WS spine:
 * - Supports both legacy /ws/recall and contract path /session/:id
 * - Replays missed SessionEvent frames when ?since=<ts> is provided
 * - Broadcasts live SessionEvent frames (ingest, line_state, word_timings, audio, ink, hint)
 */
export function attachRecallWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws, req) => {
    metrics.recordWsConnect();
    const sessionId = extractSessionId(req.url);
    const sinceTs = extractSinceTs(req.url);

    sendSafe(ws, {
      type: 'ready',
      v: EVENT_SCHEMA_VERSION,
      sessionId,
      ts: Date.now(),
    });

    if (!sessionId) {
      ws.on('close', () => metrics.recordWsDrop());
      return;
    }

    const missed = sessionManager.eventsSince(sessionId, sinceTs);
    for (const ev of missed) {
      sendSafe(ws, ev);
    }

    const unsubscribe = sessionManager.subscribe(sessionId, (event: SessionEvent) => {
      sendSafe(ws, event);
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString('utf8')) as {
          t?: SessionEvent['t'];
          payload?: Record<string, unknown>;
        };
        if (msg.t && msg.payload && typeof msg.payload === 'object') {
          sessionManager.emit(sessionId, msg.t, msg.payload);
        }
      } catch {
        sendSafe(ws, {
          type: 'error',
          error: 'Malformed SessionEvent JSON frame',
          ts: Date.now(),
        });
      }
    });

    ws.on('close', () => {
      unsubscribe();
      metrics.recordWsDrop();
    });
  });
}
