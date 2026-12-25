import type { WebSocketServer } from 'ws';

/** /ws/recall — stream mic audio to Saaras v4, batch-score recalled ideas with Sarvam Prism every ~10s, and reveal recalled lines. */
export function attachRecallWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'ready' }));
  });
}
