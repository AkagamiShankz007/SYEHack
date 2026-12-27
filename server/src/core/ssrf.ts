/**
 * SSRF guard for URL intake (WP8).
 * - Requires HTTPS only (rejects http://, file://, ftp://, etc.)
 * - Rejects loopback, private RFC1918, link-local, and CGNAT hosts/IPs.
 */

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
];

export function validateSafeIntakeUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS URLs are allowed for intake' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (BLOCKED_HOST_PATTERNS.some((re) => re.test(host))) {
    return { ok: false, error: `Refused private or loopback host: ${host}` };
  }

  return { ok: true, url: parsed };
}
