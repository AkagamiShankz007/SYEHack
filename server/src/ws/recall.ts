import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { sessionManager } from '../core/session.ts';

const MAX_FRAME_BYTES = 64 * 1024;
const ALLOWED_CLIENT_EVENTS = new Set(['hello', 'audio_input', 'speech_start', 'speech_end', 'end', 'ping']);

/**
 * Hardened WebSocket handler for recall sessions (WP3).
 * - Rejects forged { t, payload } frames so clients can never inject ink/line_state events.
 * - Supports both /session/:id and /ws/recall?sessionId=...
 * - Enforces 64 kB per-frame cap.
 */
export function attachRecallWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathMatch = url.pathname.match(/^\/session\/([^/]+)$/);
    const sessionId =
      pathMatch?.[1] ?? url.searchParams.get('sessionId') ?? url.searchParams.get('session') ?? '';
    const sinceRaw = url.searchParams.get('since');
    const sinceTs = sinceRaw ? Number(sinceRaw) : undefined;

    if (!sessionId) {
      ws.send(JSON.stringify({ event: 'ready', ts: Date.now() }));
      ws.on('message', (raw) => {
        if (Buffer.byteLength(raw.toString()) > MAX_FRAME_BYTES) {
          ws.send(JSON.stringify({ event: 'error', code: 'FRAME_TOO_LARGE', message: 'Frame exceeds 64 kB' }));
          return;
        }
        try {
          const msg = JSON.parse(raw.toString()) as { event?: string; t?: string };
          if (msg.t && !msg.event) {
            ws.send(JSON.stringify({ event: 'error', code: 'FORGED_EVENT', message: 'Clients cannot emit session events.' }));
            return;
          }
          if (msg.event === 'ping') {
            ws.send(JSON.stringify({ event: 'pong', ts: Date.now() }));
            return;
          }
          if (!msg.event || !ALLOWED_CLIENT_EVENTS.has(msg.event)) {
            ws.send(JSON.stringify({ event: 'error', code: 'INVALID_EVENT', message: 'Unsupported client frame.' }));
          }
        } catch {
          ws.send(JSON.stringify({ event: 'error', code: 'INVALID_JSON', message: 'Invalid JSON frame.' }));
        }
      });
      return;
    }

    const session = sessionManager.get(sessionId);
    if (!session) {
      ws.close(4404, 'Unknown session');
      return;
    }

    ws.send(JSON.stringify({ event: 'ready', sessionId, ts: Date.now() }));

    // Replay prior server-generated events after `since` (default: all).
    const history = sessionManager.eventsSince(sessionId, Number.isFinite(sinceTs) ? sinceTs : -1);
    for (const event of history) {
      ws.send(JSON.stringify(event));
    }

    const unsubscribe = sessionManager.subscribe(sessionId, (event) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(event));
      }
    });

    ws.on('message', (raw) => {
      if (Buffer.byteLength(raw.toString()) > MAX_FRAME_BYTES) {
        ws.send(JSON.stringify({ event: 'error', code: 'FRAME_TOO_LARGE', message: 'Frame exceeds 64 kB' }));
        return;
      }
      try {
        const msg = JSON.parse(raw.toString()) as { event?: string; t?: string; payload?: unknown };
        // Explicitly reject forged session events from untrusted clients.
        if (msg.t && !msg.event) {
          ws.send(
            JSON.stringify({
              event: 'error',
              code: 'FORGED_EVENT',
              message: 'Clients cannot emit ink, line_state, or word_timings events.',
            }),
          );
          return;
        }
        if (msg.event === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', ts: Date.now() }));
          return;
        }
        if (!msg.event || !ALLOWED_CLIENT_EVENTS.has(msg.event)) {
          ws.send(JSON.stringify({ event: 'error', code: 'INVALID_EVENT', message: 'Unsupported client frame.' }));
        }
      } catch {
        ws.send(JSON.stringify({ event: 'error', code: 'INVALID_JSON', message: 'Invalid JSON frame.' }));
      }
    });

    ws.on('close', () => {
      unsubscribe();
    });
  });
}
