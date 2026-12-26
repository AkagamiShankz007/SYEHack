import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  capturePageToLines,
  getLiveCaptureSession,
  startLiveCaptureSession,
  stopLiveCaptureSession,
  submitLiveCaptureFrame,
  type CapturePhotoInput,
} from '../core/camera.ts';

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

/** POST /api/capture/photo — F7 photo OCR -> segmented lines in lineStore. */
export async function handleCapturePhoto(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET') !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/capture/photo' });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const result = await capturePageToLines(body as unknown as CapturePhotoInput);
    sendJson(res, 201, {
      bookId: result.book.bookId,
      title: result.book.title,
      source: result.source,
      quality: result.quality,
      warnings: result.warnings,
      lineCount: result.segmentedLines.length,
      lines: result.book.lines,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Photo capture failed';
    const status = message.includes('SARVAM_API_KEY') ? 503 : 422;
    sendJson(res, status, { error: message });
  }
}

/**
 * POST /api/capture/live — F8 live capture lifecycle:
 *   action: "start" | "frame" | "stop"
 * GET  /api/capture/live/:liveId — inspect stats and captured lines.
 */
export async function handleLiveCapture(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';

  if (method === 'GET') {
    const liveId = url.pathname.split('/')[4] ?? '';
    const record = getLiveCaptureSession(liveId);
    if (!record) {
      sendJson(res, 404, { error: `Live capture session not found: ${liveId}` });
      return;
    }
    sendJson(res, 200, {
      id: record.id,
      title: record.title,
      active: record.active,
      framesReceived: record.framesReceived,
      framesAccepted: record.framesAccepted,
      framesDeduped: record.framesDeduped,
      lineCount: record.capturedLines.length,
      capturedLines: record.capturedLines,
      updatedAt: record.updatedAt,
    });
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/capture/live or GET /api/capture/live/:id' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : 'start';

    if (action === 'start') {
      const record = startLiveCaptureSession({
        title: typeof body.title === 'string' ? body.title : undefined,
        sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
      });
      sendJson(res, 201, {
        id: record.id,
        active: record.active,
        framesReceived: record.framesReceived,
        framesAccepted: record.framesAccepted,
        framesDeduped: record.framesDeduped,
      });
      return;
    }

    const liveId = typeof body.liveId === 'string' ? body.liveId : '';
    if (!liveId) {
      sendJson(res, 400, { error: 'Field "liveId" is required for frame/stop actions.' });
      return;
    }

    if (action === 'frame') {
      const text = typeof body.text === 'string' ? body.text : '';
      const frame = submitLiveCaptureFrame(liveId, text);
      sendJson(res, 200, frame);
      return;
    }

    if (action === 'stop') {
      const record = stopLiveCaptureSession(liveId);
      if (!record) {
        sendJson(res, 404, { error: `Live capture session not found: ${liveId}` });
        return;
      }
      sendJson(res, 200, {
        id: record.id,
        active: record.active,
        framesReceived: record.framesReceived,
        framesAccepted: record.framesAccepted,
        framesDeduped: record.framesDeduped,
        lineCount: record.capturedLines.length,
        capturedLines: record.capturedLines,
      });
      return;
    }

    sendJson(res, 400, { error: `Unsupported action: ${action}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Live capture error';
    sendJson(res, 400, { error: message });
  }
}
