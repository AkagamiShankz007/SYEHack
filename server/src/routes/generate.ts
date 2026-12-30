import type { IncomingMessage, ServerResponse } from 'node:http';
import { generateModuleArtifacts } from '../sarvam/llm.ts';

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

/** POST /api/generate, generate ideas, summary, and 3-card quiz via Sarvam 105B. Returns unavailable when offline. */
export async function handleGenerate(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET') !== 'POST') {
    sendJson(res, 405, { error: 'Use POST /api/generate' });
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
  const lineIds = Array.isArray(body.lineIds) ? (body.lineIds as string[]) : [];
  if (!text) {
    sendJson(res, 400, { error: 'Field "text" is required' });
    return;
  }

  if (!process.env.SARVAM_API_KEY) {
    sendJson(res, 503, {
      status: 'unavailable',
      reason: 'no_key',
      mode: 'unavailable',
      ideas: [],
      summary: '',
      flashcards: [],
      quiz: [],
    });
    return;
  }

  try {
    const artifacts = await generateModuleArtifacts(text, lineIds);
    const flashcards = artifacts.quiz.slice(0, 3).map((card) => ({
      front: card.q,
      back: card.options[card.answerIndex] ?? card.options[0] ?? '',
    }));

    sendJson(res, 200, {
      mode: 'sarvam-105b',
      ideas: artifacts.ideas,
      summary: artifacts.summary.trim(),
      flashcards,
      quiz: artifacts.quiz,
    });
  } catch {
    sendJson(res, 503, {
      status: 'unavailable',
      reason: 'upstream',
      mode: 'unavailable',
      ideas: [],
      summary: '',
      flashcards: [],
      quiz: [],
    });
  }
}
