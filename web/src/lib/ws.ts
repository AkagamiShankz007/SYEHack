import { WS_BASE } from './api.ts';

export interface RecallSocketOptions {
  sessionId?: string;
  token?: string;
  since?: number;
  onMessage: (data: unknown) => void;
  onOpen?: () => void;
  onClose?: (event: CloseEvent) => void;
}

export function buildRecallWsUrl(options: Pick<RecallSocketOptions, 'sessionId' | 'token' | 'since'>): string {
  if (options.sessionId) {
    const params = new URLSearchParams();
    if (options.since !== undefined) params.set('since', String(options.since));
    const qs = params.toString();
    return `${WS_BASE}/session/${encodeURIComponent(options.sessionId)}${qs ? `?${qs}` : ''}`;
  }
  return `${WS_BASE}/ws/recall`;
}

export function createRecallSocket(
  onMessageOrOptions: ((data: unknown) => void) | RecallSocketOptions,
): WebSocket {
  const options: RecallSocketOptions =
    typeof onMessageOrOptions === 'function'
      ? { onMessage: onMessageOrOptions }
      : onMessageOrOptions;

  const ws = new WebSocket(buildRecallWsUrl(options));
  ws.addEventListener('open', () => {
    if (options.token) {
      ws.send(JSON.stringify({ event: 'hello', token: options.token }));
    }
    options.onOpen?.();
  });
  ws.addEventListener('message', (event) => {
    try {
      options.onMessage(JSON.parse(String(event.data)));
    } catch {
      options.onMessage(event.data);
    }
  });
  if (options.onClose) {
    ws.addEventListener('close', options.onClose);
  }
  return ws;
}
