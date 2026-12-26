import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { handleHint } from './routes/hint.ts';
import { handleMark } from './routes/mark.ts';
import { handleGetOverrules, handlePostOverrule } from './routes/overrule.ts';

/**
 * Lightweight standalone server for Pod 1 (Chiranth) endpoints:
 * - POST /api/mark      (F2 — Prism calibrated marking)
 * - POST /api/hint      (F22 — Socratic whisper hint on >= 5000 ms stall)
 * - GET/POST /api/overrules (F14 — false-amber overrule ledger)
 *
 * Uses only Node built-ins so Checkpoint 2 demos run cleanly even before ws/pg install.
 */
export function createMarkingServer(): http.Server {
  return http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    const method = req.method ?? 'GET';

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,x-lane',
      });
      res.end();
      return;
    }

    if (url.startsWith('/api/mark') && method === 'POST') return handleMark(req, res);
    if (url.startsWith('/api/hint') && method === 'POST') return handleHint(req, res);
    if (url.startsWith('/api/overrules') && method === 'GET') return handleGetOverrules(req, res);
    if (url.startsWith('/api/overrules') && method === 'POST') return handlePostOverrule(req, res);

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'kitaab-band-marking',
        endpoints: ['POST /api/mark', 'POST /api/hint', 'GET /api/overrules', 'POST /api/overrules'],
        prismMode: process.env.SARVAM_API_KEY ? 'prism' : 'deterministic-fallback',
      }),
    );
  });
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const PORT = Number(process.env.PORT ?? 3001);
  const server = createMarkingServer();
  server.listen(PORT, '127.0.0.1', () => {
    const mode = process.env.SARVAM_API_KEY ? 'prism' : 'deterministic-fallback';
    console.log(`Kitaab Band marking server listening on http://127.0.0.1:${PORT} (mode: ${mode})`);
  });
}
