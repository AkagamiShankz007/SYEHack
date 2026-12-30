import { readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { handleIngest } from './routes/ingest.ts';
import { handleIngest as handleIntake } from './routes/intake.ts';
import { handleCapturePhoto, handleLiveCapture } from './routes/camera.ts';
import { handleTranslate } from './routes/translate.ts';
import { handleReturning } from './routes/returning.ts';
import { handleReplay } from './routes/replay.ts';
import { handleWeeklyReport } from './routes/weeklyReport.ts';
import { handleRoom } from './routes/room.ts';
import { handleExport } from './routes/export.ts';
import { handleCreateSession, handleGetMetrics, handleGetSession } from './routes/session.ts';
import { handleGenerate } from './routes/generate.ts';
import { handleAudio } from './routes/audio.ts';
import { handleProgress } from './routes/progress.ts';
import { handleClaimHabit, handleGetHabit, handleRepairHabit } from './routes/habit.ts';
import { handleGetBookProgress, handleGetEpisodes, handleGetMomentum } from './routes/episodes.ts';
import { handleGetRedteam, handlePostShareCard } from './routes/share.ts';
import { handleMark } from './routes/mark.ts';
import { handleHint } from './routes/hint.ts';
import { handleGetOverrules, handlePostOverrule } from './routes/overrule.ts';
import { handleFsrsRefresh } from './routes/fsrs.ts';
import { handleContradictions } from './routes/contradictions.ts';
import { handleClassify } from './routes/classify.ts';
import { handleGetBenchmark } from './routes/benchmark.ts';
import { handlePreread } from './routes/preread.ts';
import { handleGetBook, handleListBooks } from './routes/books.ts';
import { handleGenerateLie, handleVerifyLie } from './routes/lie.ts';
import { handleStt } from './routes/stt.ts';
import { registerSampleBooks } from './core/sampleBooks.ts';
import { getEstimatedInrToday, getSpendByProductToday } from './sarvam/client.ts';
import { getSemanticCacheStats } from './sarvam/embeddings.ts';
import { attachRecallWebSocket } from './ws/recall.ts';

const START_TIME = Date.now();
const WEB_DIST_DIR = path.resolve(import.meta.dirname, '../../web/dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function getCorsHeaders(): Record<string, string> {
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
  if (!allowedOrigin) {
    return { 'Access-Control-Allow-Origin': '*' };
  }
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    Vary: 'Origin',
  };
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...getCorsHeaders(),
  });
  res.end(JSON.stringify(body));
}

function tryServeStatic(reqPath: string, method: string, res: http.ServerResponse): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (reqPath.startsWith('/api/')) return false;

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.join(WEB_DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  const trySend = (filePath: string, cacheControl: string): boolean => {
    try {
      const stat = statSync(filePath);
      if (!stat.isFile()) return false;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        res.end(readFileSync(filePath));
      }
      return true;
    } catch {
      return false;
    }
  };

  if (candidate.startsWith(WEB_DIST_DIR)) {
    const isImmutableAsset = reqPath.startsWith('/assets/');
    if (trySend(candidate, isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache')) {
      return true;
    }
  }

  // SPA fallback only for non-/api GET/HEAD requests
  return trySend(path.join(WEB_DIST_DIR, 'index.html'), 'no-cache');
}

export function createAppServer(): http.Server {
  registerSampleBooks();
  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url ?? '/';
    const urlPath = new URL(rawUrl, 'http://localhost').pathname;
    const method = req.method ?? 'GET';

    if (method === 'OPTIONS') {
      const cors = getCorsHeaders();
      res.writeHead(204, {
        ...cors,
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (urlPath.startsWith('/api/')) {
      for (const [key, value] of Object.entries(getCorsHeaders())) {
        res.setHeader(key, value);
      }
    }

    if (urlPath === '/api/health' && (method === 'GET' || method === 'HEAD')) {
      if (method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          ...getCorsHeaders(),
        });
        res.end();
        return;
      }
      sendJson(res, 200, {
        ok: true,
        version: '0.1.0',
        commit: process.env.RENDER_GIT_COMMIT ?? process.env.APP_COMMIT ?? 'local',
        sarvam: { configured: Boolean(process.env.SARVAM_API_KEY) },
        storage: 'browser',
        cache: { driver: 'memory', ...getSemanticCacheStats() },
        spendTodayInr: getEstimatedInrToday(),
        spendByProductInr: getSpendByProductToday(),
        uptime_s: Math.round((Date.now() - START_TIME) / 1000),
      });
      return;
    }

    if (rawUrl.startsWith('/api/habit/repair') && method === 'POST') return handleRepairHabit(req, res);
    if (rawUrl.startsWith('/api/habit/claim') && method === 'POST') return handleClaimHabit(req, res);
    if (rawUrl.startsWith('/api/habit') && method === 'GET') return handleGetHabit(req, res);
    if (rawUrl.startsWith('/api/episodes/') && method === 'GET') return handleGetEpisodes(req, res);
    if (rawUrl.startsWith('/api/progress/') && method === 'GET') return handleGetBookProgress(req, res);
    if (rawUrl.startsWith('/api/momentum') && method === 'GET') return handleGetMomentum(req, res);
    if (rawUrl.startsWith('/api/share/card') && method === 'POST') return handlePostShareCard(req, res);
    if (rawUrl.startsWith('/api/redteam') && method === 'GET') return handleGetRedteam(req, res);
    if (urlPath === '/api/lie' && method === 'POST') return handleGenerateLie(req, res);
    if (urlPath === '/api/lie/verify' && method === 'POST') return handleVerifyLie(req, res);
    if (urlPath === '/api/books' && method === 'GET') return handleListBooks(req, res);
    if (urlPath.startsWith('/api/books/') && method === 'GET') {
      const bookId = urlPath.slice('/api/books/'.length);
      return handleGetBook(req, res, bookId);
    }
    if (rawUrl.startsWith('/api/mark') && method === 'POST') return handleMark(req, res);
    if (rawUrl.startsWith('/api/fsrs/refresh') && method === 'POST') return handleFsrsRefresh(req, res);
    if (rawUrl.startsWith('/api/contradictions') && method === 'POST') return handleContradictions(req, res);
    if (rawUrl.startsWith('/api/classify') && method === 'POST') return handleClassify(req, res);
    if (rawUrl.startsWith('/api/benchmark') && method === 'GET') return handleGetBenchmark(req, res);
    if (rawUrl.startsWith('/api/preread') && method === 'POST') return handlePreread(req, res);
    if (rawUrl.startsWith('/api/stt') && method === 'POST') return handleStt(req, res);
    if (rawUrl.startsWith('/api/hint') && method === 'POST') return handleHint(req, res);
    if (rawUrl.startsWith('/api/overrules') && method === 'GET') return handleGetOverrules(req, res);
    if (rawUrl.startsWith('/api/overrules') && method === 'POST') return handlePostOverrule(req, res);
    if (rawUrl.startsWith('/api/intake')) return handleIntake(req, res);
    if (rawUrl.startsWith('/api/capture/photo')) return handleCapturePhoto(req, res);
    if (rawUrl.startsWith('/api/capture/live')) return handleLiveCapture(req, res);
    if (rawUrl.startsWith('/api/translate')) return handleTranslate(req, res);
    if (rawUrl.startsWith('/api/returning')) return handleReturning(req, res);
    if (rawUrl.startsWith('/api/replay')) return handleReplay(req, res);
    if (rawUrl.startsWith('/api/report/weekly')) return handleWeeklyReport(req, res);
    if (rawUrl.startsWith('/api/room')) return handleRoom(req, res);
    if (rawUrl.startsWith('/api/export/')) return handleExport(req, res);
    if (urlPath === '/api/session' && method === 'POST') return handleCreateSession(req, res);
    if (rawUrl.startsWith('/api/session/') && method === 'GET') {
      const id = urlPath.split('/')[3] ?? '';
      return handleGetSession(req, res, id);
    }
    if (rawUrl.startsWith('/api/metrics') && method === 'GET') return handleGetMetrics(req, res);
    if (rawUrl.startsWith('/api/ingest')) return handleIngest(req, res);
    if (rawUrl.startsWith('/api/generate')) return handleGenerate(req, res);
    if (rawUrl.startsWith('/api/audio')) return handleAudio(req, res);
    if (rawUrl.startsWith('/api/progress')) return handleProgress(req, res);

    if (tryServeStatic(urlPath, method, res)) return;

    sendJson(res, 404, { error: 'not found' });
  });

  const wss = new WebSocketServer({ noServer: true });
  attachRecallWebSocket(wss);
  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/recall' || /^\/session\/[^/]+$/.test(pathname)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }
    socket.destroy();
  });
  return server;
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const PORT = Number(process.env.PORT ?? 3001);
  const HOST = process.env.HOST ?? '0.0.0.0';
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`Kitaab Band server listening on http://${HOST}:${PORT}`);
  });
}
