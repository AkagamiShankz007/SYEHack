import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createAppServer } from '../server/src/index.ts';
import { registerSampleBooks } from '../server/src/core/sampleBooks.ts';
import { computeLineId } from '../server/src/core/lineStore.ts';

test('W1: registerSampleBooks loads 4 public-domain books with sha256 line IDs', () => {
  const books = registerSampleBooks();
  assert.ok(books.length >= 4, `expected >= 4 sample books, got ${books.length}`);
  const railways = books.find((b) => b.bookId === 'sample-indian-railways-dates');
  assert.ok(railways, 'railways sample must be loaded');
  assert.ok(railways.sections.length >= 1);
  const firstLine = railways.sections[0].lines[0];
  assert.equal(
    firstLine.id,
    computeLineId(railways.bookId, firstLine.ordinal, firstLine.text),
    'line ID must equal sha256(bookId + ordinal + text)',
  );
  assert.ok(books.some((b) => b.lang === 'hi'), 'Hindi sample must be present');
  assert.ok(books.some((b) => b.lang === 'kn'), 'Kannada sample must be present');
});

test('W1: GET /api/books and GET /api/books/:id return real server-registered books and 404 for unknown', async () => {
  const server = createAppServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    const listRes = await fetch(`http://127.0.0.1:${port}/api/books`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { books: Array<{ bookId: string }> };
    assert.ok(listJson.books.length >= 4);

    const bookRes = await fetch(`http://127.0.0.1:${port}/api/books/sample-indian-railways-dates`);
    assert.equal(bookRes.status, 200);
    const bookJson = (await bookRes.json()) as {
      bookId: string;
      sections: Array<{ id: string; lines: Array<{ id: string; text: string }> }>;
    };
    assert.equal(bookJson.bookId, 'sample-indian-railways-dates');
    assert.equal(bookJson.sections[0].id, 'sample-indian-railways-dates#1');
    assert.ok(bookJson.sections[0].lines.length >= 4);

    const missRes = await fetch(`http://127.0.0.1:${port}/api/books/does-not-exist`);
    assert.equal(missRes.status, 404);

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { storage: string; spendTodayInr: number };
    assert.equal(health.storage, 'browser');
    assert.equal(typeof health.spendTodayInr, 'number');

    const badMark = await fetch(`http://127.0.0.1:${port}/api/mark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: 'fixture-public-domain-01',
        lineIds: ['fake-id'],
        answer: 'test answer',
      }),
    });
    assert.equal(badMark.status, 404, 'fixture fallback must be gone from /api/mark');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
