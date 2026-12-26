import type { IncomingMessage, ServerResponse } from 'node:http';
import { FIXTURE_BOOK_ID, FIXTURE_HABIT_STATE, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { buildEpisodePlan, buildSpoilerSafeRecap } from '../core/episodes.ts';
import { projectBookMomentum } from '../core/momentum.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

/** GET /api/episodes/:bookId?chaptersPerDay=1&chapter=1 */
export async function handleGetEpisodes(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const bookId = decodeURIComponent(url.pathname.replace(/^\/api\/episodes\//, '') || FIXTURE_BOOK_ID);
  const chaptersPerDay = Number(url.searchParams.get('chaptersPerDay') ?? 1);
  const currentChapter = Number(url.searchParams.get('chapter') ?? 1);

  const plan = buildEpisodePlan(bookId, FIXTURE_LINES, chaptersPerDay, currentChapter);
  const recap = buildSpoilerSafeRecap(bookId, FIXTURE_LINES, plan.cliffhangerAt);
  sendJson(res, 200, { plan, recap });
}

/** GET /api/progress/:bookId */
export async function handleGetBookProgress(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const bookId = decodeURIComponent(url.pathname.replace(/^\/api\/progress\//, '') || FIXTURE_BOOK_ID);
  const momentum = projectBookMomentum(bookId, FIXTURE_HABIT_STATE.dueLines, 1);
  sendJson(res, 200, {
    bookId,
    totalLines: FIXTURE_LINES.length,
    momentum,
  });
}

/** GET /api/momentum?bookId=... */
export async function handleGetMomentum(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const bookId = url.searchParams.get('bookId') ?? FIXTURE_BOOK_ID;
  const projection = projectBookMomentum(bookId, FIXTURE_HABIT_STATE.dueLines, 1);
  sendJson(res, 200, { projections: [projection] });
}
