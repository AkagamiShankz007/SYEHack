const envApi =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).trim().replace(/\/$/, '')
    : '';

export const API_BASE = envApi;

export function getWsBase(): string {
  const envWs =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_WS_URL
      ? String(import.meta.env.VITE_WS_URL).trim().replace(/\/$/, '')
      : '';
  if (envWs) return envWs;
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }
  return 'ws://localhost:3001';
}

export const WS_BASE = getWsBase();

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}
