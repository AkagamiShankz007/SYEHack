import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSarvamApiKey, SarvamApiError } from '../sarvam/client.ts';
import { transcribeAudioClip } from '../sarvam/stt.ts';

const MAX_STT_BYTES = 10 * 1024 * 1024; // 10 MB (~30s WAV/WebM)

function readBufferBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** POST /api/stt (WP3 — Saaras v4 REST fallback for browsers without AudioWorklet/WS). */
export async function handleStt(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    getSarvamApiKey();
  } catch {
    sendJson(res, 503, { error: 'NO_KEY', message: 'SARVAM_API_KEY is not set; type your retell instead.' });
    return;
  }

  let bodyBuf: Buffer;
  try {
    bodyBuf = await readBufferBody(req, MAX_STT_BYTES);
  } catch {
    sendJson(res, 413, { error: 'Audio clip exceeds 10 MB limit' });
    return;
  }

  const contentType = String(req.headers['content-type'] ?? 'audio/webm');
  let audioBuffer = bodyBuf;
  let mimeType = contentType;
  let languageCode: string | undefined;

  if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(bodyBuf.toString('utf8')) as {
        audioBase64?: string;
        mimeType?: string;
        languageCode?: string;
      };
      if (!parsed.audioBase64) {
        sendJson(res, 400, { error: 'audioBase64 is required' });
        return;
      }
      audioBuffer = Buffer.from(parsed.audioBase64, 'base64');
      mimeType = parsed.mimeType ?? 'audio/webm';
      languageCode = parsed.languageCode;
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON payload' });
      return;
    }
  }

  try {
    const result = await transcribeAudioClip(audioBuffer, {
      mimeType,
      languageCode,
      mode: 'verbatim',
    });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof SarvamApiError && err.code === 'CREDITS_EXHAUSTED') {
      sendJson(res, 503, { error: 'CREDITS_EXHAUSTED', message: err.message });
      return;
    }
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Saaras transcription failed',
    });
  }
}
