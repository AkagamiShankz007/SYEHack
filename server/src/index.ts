import http from 'node:http';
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
import { attachRecallWebSocket } from './ws/recall.ts';

export function createAppServer(): http.Server {
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    const method = req.method ?? 'GET';

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (url.startsWith('/api/habit/repair') && method === 'POST') return handleRepairHabit(req, res);
    if (url.startsWith('/api/habit/claim') && method === 'POST') return handleClaimHabit(req, res);
    if (url.startsWith('/api/habit') && method === 'GET') return handleGetHabit(req, res);
    if (url.startsWith('/api/episodes/') && method === 'GET') return handleGetEpisodes(req, res);
    if (url.startsWith('/api/progress/') && method === 'GET') return handleGetBookProgress(req, res);
    if (url.startsWith('/api/momentum') && method === 'GET') return handleGetMomentum(req, res);
    if (url.startsWith('/api/share/card') && method === 'POST') return handlePostShareCard(req, res);
    if (url.startsWith('/api/redteam') && method === 'GET') return handleGetRedteam(req, res);
    if (url.startsWith('/api/mark') && method === 'POST') return handleMark(req, res);
    if (url.startsWith('/api/fsrs/refresh') && method === 'POST') return handleFsrsRefresh(req, res);
    if (url.startsWith('/api/contradictions') && method === 'POST') return handleContradictions(req, res);
    if (url.startsWith('/api/classify') && method === 'POST') return handleClassify(req, res);
    if (url.startsWith('/api/benchmark') && method === 'GET') return handleGetBenchmark(req, res);
    if (url.startsWith('/api/preread') && method === 'POST') return handlePreread(req, res);
    if (url.startsWith('/api/hint') && method === 'POST') return handleHint(req, res);
    if (url.startsWith('/api/overrules') && method === 'GET') return handleGetOverrules(req, res);
    if (url.startsWith('/api/overrules') && method === 'POST') return handlePostOverrule(req, res);
    if (url.startsWith('/api/intake')) return handleIntake(req, res);
    if (url.startsWith('/api/capture/photo')) return handleCapturePhoto(req, res);
    if (url.startsWith('/api/capture/live')) return handleLiveCapture(req, res);
    if (url.startsWith('/api/translate')) return handleTranslate(req, res);
    if (url.startsWith('/api/returning')) return handleReturning(req, res);
    if (url.startsWith('/api/replay')) return handleReplay(req, res);
    if (url.startsWith('/api/report/weekly')) return handleWeeklyReport(req, res);
    if (url.startsWith('/api/room')) return handleRoom(req, res);
    if (url.startsWith('/api/export/')) return handleExport(req, res);
    if (url === '/api/session' && method === 'POST') return handleCreateSession(req, res);
    if (url.startsWith('/api/session/') && method === 'GET') {
      const id = new URL(url, 'http://localhost').pathname.split('/')[3] ?? '';
      return handleGetSession(req, res, id);
    }
    if (url.startsWith('/api/metrics') && method === 'GET') return handleGetMetrics(req, res);
    if (url.startsWith('/api/ingest')) return handleIngest(req, res);
    if (url.startsWith('/api/generate')) return handleGenerate(req, res);
    if (url.startsWith('/api/audio')) return handleAudio(req, res);
    if (url.startsWith('/api/progress')) return handleProgress(req, res);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'kitaab-band' }));
  });

  const wss = new WebSocketServer({ server, path: '/ws/recall' });
  attachRecallWebSocket(wss);
  return server;
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const PORT = Number(process.env.PORT ?? 3001);
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`Kitaab Band server listening on http://localhost:${PORT}`);
  });
}
