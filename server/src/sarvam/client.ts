/** Shared Sarvam API client configuration (reads SARVAM_API_KEY from server env). */
export const SARVAM_API_BASE = 'https://api.sarvam.ai';

export function getSarvamApiKey(): string {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    throw new Error('SARVAM_API_KEY is not set');
  }
  return key;
}
