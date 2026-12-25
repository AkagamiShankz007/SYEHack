import http from 'node:http';
import { WebSocketServer } from 'ws';
import { handleIngest } from './routes/ingest.ts';
import { handleGenerate } from './routes/generate.ts';
import { handleAudio } from './routes/audio.ts';
import { handleProgress } from './routes/progress.ts';
import { attachRecallWebSocket } from './ws/recall.ts';

const PORT = Number(process.env.PORT ?? 3001);

const server = http.createServer(async (req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api/ingest')) return handleIngest(req, res);
  if (url.startsWith('/api/generate')) return handleGenerate(req, res);
  if (url.startsWith('/api/audio')) return handleAudio(req, res);
  if (url.startsWith('/api/progress')) return handleProgress(req, res);

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, service: 'kitaab-band' }));
});

const wss = new WebSocketServer({ server, path: '/ws/recall' });
attachRecallWebSocket(wss);

server.listen(PORT, () => {
  console.log(`Kitaab Band server listening on http://localhost:${PORT}`);
});
