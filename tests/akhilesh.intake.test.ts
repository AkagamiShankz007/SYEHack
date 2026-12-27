import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  IntakeError,
  clearIntakeJobs,
  ingestDocument,
  isPaywalledUrl,
  parseKindleClippings,
  parseRtf,
} from '../server/src/core/intake.ts';
import { lineStore, reconstructText } from '../server/src/core/lineStore.ts';
import { handleIngest } from '../server/src/routes/intake.ts';

test('6 fixture books round-trip byte-identical through lossless intake', async () => {
  lineStore.clear();
  clearIntakeJobs();

  const fixtures = [
    {
      name: 'fixture-txt',
      req: {
        mode: 'file' as const,
        filename: 'cabuliwallah.txt',
        title: 'Cabuliwallah',
        text: 'My five-year-old daughter Mini cannot live without chattering.\nI really believe that in all her life she has not wasted a minute in silence.',
      },
      expected:
        'My five-year-old daughter Mini cannot live without chattering.\nI really believe that in all her life she has not wasted a minute in silence.',
    },
    {
      name: 'fixture-md',
      req: {
        mode: 'file' as const,
        filename: 'notes.md',
        title: 'Reading Notes',
        text: '# Chapter 1: Recall\nClose the book before you speak.\nLet the lines return in ink.',
      },
      expected:
        '# Chapter 1: Recall\nClose the book before you speak.\nLet the lines return in ink.',
    },
    {
      name: 'fixture-paste',
      req: {
        mode: 'paste' as const,
        title: 'Pasted Essay',
        text: 'Memory is rebuilt on each retrieval.\nQuiet spacing beats frantic rereading.',
      },
      expected:
        'Memory is rebuilt on each retrieval.\nQuiet spacing beats frantic rereading.',
    },
    {
      name: 'fixture-rtf',
      req: {
        mode: 'file' as const,
        filename: 'excerpt.rtf',
        title: 'RTF Excerpt',
        text: '{\\rtf1\\ansi First sentence.\\par Second sentence.}',
      },
      expected: 'First sentence.\nSecond sentence.',
    },
    {
      name: 'fixture-html',
      req: {
        mode: 'file' as const,
        filename: 'chapter.html',
        title: 'HTML Chapter',
        text: '<html><body><p>Alpha paragraph.</p><p>Beta paragraph.</p></body></html>',
      },
      expected: 'Alpha paragraph.\nBeta paragraph.',
    },
    {
      name: 'fixture-kindle',
      req: {
        mode: 'kindle' as const,
        text: [
          'The Old Ledger (Sample)',
          '- Your Highlight on page 12 | Added on Friday, December 25, 2026',
          '',
          'The brass bell rang at dawn.',
          '==========',
          'The Old Ledger (Sample)',
          '- Your Highlight on page 12 | Added on Friday, December 25, 2026',
          '',
          'The brass bell rang at dawn.',
          '==========',
          'The Old Ledger (Sample)',
          '- Your Highlight on page 14 | Added on Friday, December 25, 2026',
          '',
          'Every line was kept in ink.',
          '==========',
        ].join('\n'),
      },
      expected: 'The brass bell rang at dawn.\nEvery line was kept in ink.',
    },
  ];

  for (const fx of fixtures) {
    const res = await ingestDocument(fx.req);
    assert.equal(res.job.status, 'ready', `${fx.name} should succeed`);
    assert.equal(reconstructText(res.book.lines), fx.expected, `${fx.name} must round-trip byte-identical`);
  }
  assert.equal(lineStore.list().length, 6);
});

test('idempotent re-ingest returns existing bookId and identical lines', async () => {
  lineStore.clear();
  clearIntakeJobs();

  const text = 'Same passage twice.\nMust not duplicate.';
  const first = await ingestDocument({ mode: 'paste', title: 'First', text });
  const second = await ingestDocument({ mode: 'paste', title: 'Second', text });

  assert.equal(first.job.deduplicated, false);
  assert.equal(second.job.deduplicated, true);
  assert.equal(second.book.bookId, first.book.bookId);
  assert.deepEqual(second.book.lines, first.book.lines);
  assert.equal(lineStore.list().length, 1);
});

test('corrupt files and empty inputs fail loudly and never store a half-book', async () => {
  lineStore.clear();
  clearIntakeJobs();

  await assert.rejects(
    () => ingestDocument({ mode: 'file', filename: 'broken.rtf', text: '{\\rtf1 unclosed' }),
    (err: unknown) => err instanceof IntakeError && err.code === 'CORRUPT_RTF',
  );
  await assert.rejects(
    () =>
      ingestDocument({
        mode: 'file',
        filename: 'broken.epub',
        contentBase64: Buffer.from('not-a-zip').toString('base64'),
      }),
    (err: unknown) => err instanceof IntakeError && err.code === 'CORRUPT_EPUB',
  );
  await assert.rejects(
    () =>
      ingestDocument({
        mode: 'file',
        filename: 'broken.docx',
        contentBase64: Buffer.from('not-a-zip').toString('base64'),
      }),
    (err: unknown) => err instanceof IntakeError && err.code === 'CORRUPT_DOCX',
  );
  await assert.rejects(
    () => ingestDocument({ mode: 'paste', text: '   \n\t  ' }),
    (err: unknown) => err instanceof IntakeError && err.code === 'EMPTY_CONTENT',
  );
  assert.throws(() => parseRtf('plain text'), IntakeError);
  assert.throws(() => parseKindleClippings('no separators here'), IntakeError);
  assert.equal(lineStore.list().length, 0, 'Zero partial books should be stored on failure');
});

test('paywalled URLs are rejected and PDF without Sarvam key fails honestly', async () => {
  assert.equal(isPaywalledUrl('https://www.nytimes.com/2026/article'), true);
  assert.equal(isPaywalledUrl('https://arxiv.org/abs/2401.00001'), false);

  await assert.rejects(
    () => ingestDocument({ mode: 'url', url: 'https://www.wsj.com/articles/test' }),
    (err: unknown) => err instanceof IntakeError && err.code === 'PAYWALL_BLOCKED' && err.status === 403,
  );

  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    await assert.rejects(
      () =>
        ingestDocument({
          mode: 'file',
          filename: 'book.pdf',
          contentBase64: Buffer.from('%PDF-1.4').toString('base64'),
        }),
      (err: unknown) =>
        err instanceof IntakeError && err.code === 'SARVAM_KEY_MISSING' && err.status === 501,
    );
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }
});

test('remote PDF URLs (e.g. arxiv.org/pdf/...) route through Sarvam Document AI and never store raw %PDF bytes', async () => {
  lineStore.clear();
  clearIntakeJobs();
  const prevKey = process.env.SARVAM_API_KEY;
  const prevFetch = globalThis.fetch;

  delete process.env.SARVAM_API_KEY;
  globalThis.fetch = (async () =>
    new Response(Buffer.from('%PDF-1.5\n1 0 obj\n<< /Filter /FlateDecode >>'), {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    })) as typeof fetch;

  try {
    await assert.rejects(
      () => ingestDocument({ mode: 'url', url: 'https://arxiv.org/pdf/1706.03762' }),
      (err: unknown) =>
        err instanceof IntakeError && err.code === 'SARVAM_KEY_MISSING' && err.status === 501,
    );
    assert.equal(lineStore.list().length, 0, 'Must never store raw PDF binary bytes');

    process.env.SARVAM_API_KEY = 'test-pdf-url-key';
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('arxiv.org/pdf/')) {
        return new Response(Buffer.from('%PDF-1.5 binary'), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }
      if (url.includes('/doc-ai/v1/job/parse')) {
        return new Response(JSON.stringify({ job_id: 'pdf-url-job', status: 'completed' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/results')) {
        return new Response(
          JSON.stringify({
            documents: [
              {
                pages: [
                  {
                    page_num: 1,
                    blocks: [{ reading_order: 1, text: 'Attention Is All You Need' }],
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const result = await ingestDocument({ mode: 'url', url: 'https://arxiv.org/pdf/1706.03762' });
    assert.equal(result.book.title, 'arXiv 1706.03762');
    assert.equal(result.book.lines[0].text, 'Attention Is All You Need');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    else delete process.env.SARVAM_API_KEY;
  }
});

test('POST /api/intake and GET /api/intake/:id/status round-trip over HTTP', async () => {
  lineStore.clear();
  clearIntakeJobs();

  const server = http.createServer(async (req, res) => {
    if ((req.url ?? '/').startsWith('/api/intake')) return handleIngest(req, res);
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const postRes = await fetch(`${baseUrl}/api/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'paste',
        title: 'Demo Passage',
        text: 'Line alpha.\nLine beta.',
      }),
    });
    assert.equal(postRes.status, 201);
    const created = (await postRes.json()) as { id: string; status: string; lineCount: number };
    assert.equal(created.status, 'ready');
    assert.equal(created.lineCount, 2);

    const statusRes = await fetch(`${baseUrl}/api/intake/${created.id}/status`);
    assert.equal(statusRes.status, 200);
    const status = (await statusRes.json()) as { id: string; status: string; lineCount: number };
    assert.equal(status.id, created.id);
    assert.equal(status.status, 'ready');
    assert.equal(status.lineCount, 2);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
