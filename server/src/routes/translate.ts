import type { IncomingMessage, ServerResponse } from 'node:http';
import { translateText } from '../sarvam/translate.ts';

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

/** POST /api/translate — Mayura translation / Hinglish code-mixed transliteration (F10). */
export async function handleTranslate(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET') !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/translate' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return;
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const targetLang = typeof body.targetLang === 'string' ? body.targetLang.trim() : 'hinglish';
  const sourceLang = typeof body.sourceLang === 'string' ? body.sourceLang.trim() : undefined;

  if (!text) {
    sendJson(res, 400, { error: 'Field "text" is required' });
    return;
  }

  try {
    const translated = await translateText(text, targetLang, {
      sourceLang,
      mode: targetLang.toLowerCase() === 'hinglish' ? 'code-mixed' : undefined,
    });
    sendJson(res, 200, {
      sourceLang: sourceLang ?? 'auto',
      targetLang,
      model: 'mayura:v1',
      mode: targetLang.toLowerCase() === 'hinglish' ? 'code-mixed' : 'formal',
      translated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Mayura translation failed';
    const status = message.includes('SARVAM_API_KEY') ? 503 : 502;
    sendJson(res, status, {
      error: message,
      fallback: 'Translation unavailable; original text remains visible.',
    });
  }
}
