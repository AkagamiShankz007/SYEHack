const WS_URL = import.meta.env.VITE_WS_URL ?? 'ws://localhost:3001/ws/recall';

export function createRecallSocket(onMessage: (data: unknown) => void): WebSocket {
  const ws = new WebSocket(WS_URL);
  ws.addEventListener('message', (event) => {
    try {
      onMessage(JSON.parse(String(event.data)));
    } catch {
      onMessage(event.data);
    }
  });
  return ws;
}
