import type { IncomingMessage, ServerResponse } from 'node:http';
import { playReadAlongLine, setReadAlongPaused } from '../core/readAlong.ts';
import { synthesizeSpeech } from '../sarvam/tts.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

/**
 * POST /api/audio — synthesize a line via Bulbul v4 Flash.
 * POST /api/audio/readalong — prefetch lines + emit word_timings WS frames (F9).
 */
export async function handleAudio(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET') !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed; use POST /api/audio' });
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return;
  }

  if (url.pathname.startsWith('/api/audio/readalong')) {
    const action = typeof body.action === 'string' ? body.action : 'play';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    if (!sessionId) {
      sendJson(res, 400, { error: 'Field "sessionId" is required' });
      return;
    }
    if (action === 'pause' || action === 'resume') {
      const state = setReadAlongPaused(sessionId, action === 'pause');
      if (!state) {
        sendJson(res, 404, { error: `Read-along session not found: ${sessionId}` });
        return;
      }
      sendJson(res, 200, state);
      return;
    }

    const bookId = typeof body.bookId === 'string' ? body.bookId : '';
    const lineIndex = typeof body.lineIndex === 'number' ? body.lineIndex : 0;
    const lang = typeof body.lang === 'string' ? body.lang : 'en';
    const speaker = typeof body.speaker === 'string' ? body.speaker : undefined;
    try {
      const out = await playReadAlongLine({ sessionId, bookId, lineIndex, lang, speaker });
      sendJson(res, 200, {
        state: out.state,
        source: out.current.source,
        cacheHit: out.cacheHit,
        prefetchedLineIds: out.prefetchedLineIds,
        words: out.current.words,
        audioBase64: out.current.audioBase64,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Read-along failed';
      sendJson(res, 422, { error: message });
    }
    return;
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const lang = typeof body.lang === 'string' ? body.lang : 'en';
  const speaker = typeof body.speaker === 'string' ? body.speaker : undefined;
  if (!text) {
    sendJson(res, 400, { error: 'Field "text" is required' });
    return;
  }

  try {
    const audioBuffer = await synthesizeSpeech(text, lang, { speaker });
    sendJson(res, 200, {
      lang,
      model: 'bulbul:v4-flash',
      audioBase64: audioBuffer.toString('base64'),
      mimeType: 'audio/wav',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sarvam Bulbul TTS failed';
    const status = message.includes('SARVAM_API_KEY') ? 503 : 502;
    sendJson(res, status, {
      error: message,
      fallback: 'Audio synthesis unavailable; text reading remains available.',
    });
  }
}
