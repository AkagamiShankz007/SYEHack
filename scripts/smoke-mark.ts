/**
 * W1 live/local smoke script for server-registered sample books + /api/mark.
 * Usage: node --experimental-strip-types scripts/smoke-mark.ts [--book sample-indian-railways-dates]
 */
import { createAppServer } from '../server/src/index.ts';
import { getRegisteredBook, registerSampleBooks } from '../server/src/core/sampleBooks.ts';

const bookArgIdx = process.argv.indexOf('--book');
const bookId = bookArgIdx >= 0 ? process.argv[bookArgIdx + 1] : 'sample-indian-railways-dates';

registerSampleBooks();
const book = getRegisteredBook(bookId);
if (!book) {
  console.error(`Unknown bookId: ${bookId}`);
  process.exit(1);
}

const firstLine = book.sections[0]?.lines[0];
if (!firstLine) {
  console.error(`No lines in ${bookId}`);
  process.exit(1);
}

const server = createAppServer();
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
const addr = server.address();
const port = typeof addr === 'object' && addr ? addr.port : 0;

try {
  const cases = [
    {
      name: 'true-paraphrase',
      answer: "India's first passenger train ran on 16 April 1853 from Bori Bunder in Bombay to Thane.",
    },
    {
      name: 'wrong-year',
      answer: "India's first passenger train ran on 16 April 1854 between Bori Bunder in Bombay and Thane.",
    },
  ];

  for (const c of cases) {
    const res = await fetch(`http://127.0.0.1:${port}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, lineIds: [firstLine.id], answer: c.answer }),
    });
    const body = (await res.json()) as {
      mode?: string;
      results?: Array<{ prob: number; label: string; evidence: string; lockReason?: string; requestId?: string }>;
    };
    const r = body.results?.[0];
    console.log(
      `${c.name}: status=${res.status} mode=${body.mode} label=${r?.label} prob=${r?.prob} lock=${r?.lockReason ?? 'none'} req=${r?.requestId ?? 'n/a'}`,
    );
  }
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
