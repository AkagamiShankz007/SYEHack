/**
 * Single shared API base URL helper:
 * 1. Uses VITE_API_URL if explicitly set at build/dev time.
 * 2. In a browser without VITE_API_URL, targets the current hostname on port 3001
 *    so LAN/phone testing works automatically without hardcoding localhost.
 * 3. Falls back to http://localhost:3001 outside the browser (SSR/tests).
 */
export function getApiBase(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
      ? String(import.meta.env.VITE_API_URL).trim()
      : '';
  if (envUrl) return envUrl.replace(/\/$/, '');

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${window.location.hostname}:3001`;
  }

  return 'http://localhost:3001';
}

export const API_BASE = getApiBase();
