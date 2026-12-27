export { API_BASE, WS_BASE, getWsBase } from './api.ts';

export function getApiBase(): string {
  return typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).trim().replace(/\/$/, '')
    : '';
}
