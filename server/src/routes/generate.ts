import type { IncomingMessage, ServerResponse } from 'node:http';
import { generateModuleArtifacts } from '../sarvam/llm.ts';

interface GeneratedCard {
  front: string;
  back: string;
}

interface GeneratedModuleNotes {
  mode: 'sarvam-105b' | 'extractive-fallback';
  ideas: string[];
  summary: string;
  flashcards: GeneratedCard[];
}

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

function buildExtractiveNotes(text: string): GeneratedModuleNotes {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  const ideas = sentences.slice(0, Math.min(12, Math.max(1, sentences.length)));
  const summary = ideas.slice(0, 3).join(' ');
  const flashcards: GeneratedCard[] = ideas.slice(0, 3).map((sentence, idx) => ({
    front: `Recall key idea ${idx + 1} from this passage.`,
    back: sentence,
  }));

  return {
    mode: 'extractive-fallback',
    ideas,
    summary,
    flashcards,
  };
}

/** POST /api/generate — generate ideas, summary, and 3-card quiz via Sarvam 105B with honest fallback. */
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
    sendJson(res, 200, buildExtractiveNotes(text));
    return;
  }

  try {
    const artifacts = await generateModuleArtifacts(text, lineIds);
    const fallback = buildExtractiveNotes(text);
    const flashcards =
      artifacts.quiz.length > 0
        ? artifacts.quiz.slice(0, 3).map((card) => ({
            front: card.q,
            back: card.options[card.answerIndex] ?? card.options[0] ?? '',
          }))
        : fallback.flashcards;

    sendJson(res, 200, {
      mode: 'sarvam-105b',
      ideas: artifacts.ideas.length > 0 ? artifacts.ideas : fallback.ideas,
      summary: artifacts.summary.trim() ? artifacts.summary.trim() : fallback.summary,
      flashcards,
      quiz: artifacts.quiz,
    });
  } catch {
    sendJson(res, 200, buildExtractiveNotes(text));
  }
}
