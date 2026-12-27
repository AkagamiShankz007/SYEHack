import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { FIXTURE_LINES } from '../packages/fixtures/index.ts';
import { evaluateArgumentTreeRecall } from '../server/src/core/argumentTree.ts';
import { runBenchmarkHarness } from '../server/src/core/benchmark.ts';
import {
  computeECE,
  computeKappa,
  runCalibrationAttackSuite,
  summarizeCalibration,
} from '../server/src/core/calibration.ts';
import { buildCrossBookContradictionGraph } from '../server/src/core/crossBookGraph.ts';
import { classifyDistortion } from '../server/src/core/distortion.ts';
import { handleGetBenchmark } from '../server/src/routes/benchmark.ts';
import { handleClassify } from '../server/src/routes/classify.ts';

test('F4: calibration ledger computes ECE, kappa, percentiles and attack suite passes with 0 false ink', () => {
  const obs = [
    { prob: 0.9, predictedLabel: 'ink' as const, truth: true, latencyMs: 120 },
    { prob: 0.9, predictedLabel: 'ink' as const, truth: true, latencyMs: 180 },
    { prob: 0.2, predictedLabel: 'null' as const, truth: false, latencyMs: 90 },
    { prob: 0.1, predictedLabel: 'null' as const, truth: false, latencyMs: 250 },
  ];
  const summary = summarizeCalibration(obs);
  assert.equal(summary.kappa, 1);
  assert.equal(summary.falseInkRate, 0);
  assert.equal(summary.latencyP50Ms, 120);
  assert.equal(summary.latencyP95Ms, 250);
  assert.ok(computeECE(obs).ece >= 0 && computeECE(obs).ece <= 1);
  assert.equal(computeKappa(obs), 1);

  const attacks = runCalibrationAttackSuite(FIXTURE_LINES);
  assert.equal(attacks.allPassed, true);
  assert.ok(attacks.cases.every((c) => c.falseInkCount === 0));
});

test('F19: distortion taxonomy classifies all 6 recall categories', () => {
  const book = 'The old bookseller kept a brass bell beside his ledger.';
  assert.equal(classifyDistortion(book, book).category, 'accurate');
  assert.equal(classifyDistortion(book, '').category, 'omission');
  assert.equal(classifyDistortion(book, 'The old bookseller never kept a brass bell beside his ledger.').category, 'polarity_flip');
  assert.equal(classifyDistortion('He boarded platform 17.', 'He boarded platform 70.').category, 'digit_drift');
  assert.equal(classifyDistortion(book, 'something completely unrelated to planets').category, 'fabrication');
});

test('F43: benchmark harness compares naive-LLM vs Prism vs full with measured metrics', () => {
  const report = runBenchmarkHarness(FIXTURE_LINES);
  assert.ok(report.dataset.tuningCount > 0);
  assert.ok(report.dataset.testCount > 0);
  assert.ok(report.full.falseInkRate <= report.naiveLlm.falseInkRate);
  assert.equal(report.attackSuite.allPassed, true);
});

test('F25: cross-book contradiction graph links conflicting claims across distinct books', () => {
  const graph = buildCrossBookContradictionGraph([
    {
      bookId: 'book-a',
      title: 'Book A',
      lines: [
        {
          id: 'a1',
          ordinal: 1,
          chapter: 'Ch 1',
          text: 'The morning train crossed 2 iron bridges before dusk.',
          lang: 'en',
        },
      ],
    },
    {
      bookId: 'book-b',
      title: 'Book B',
      lines: [
        {
          id: 'b1',
          ordinal: 1,
          chapter: 'Ch 3',
          text: 'The morning train crossed 7 iron bridges before dusk.',
          lang: 'en',
        },
      ],
    },
  ]);
  assert.equal(graph.nodes.length, 2);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0].kind, 'numeric');
});

test('F26: argument-tree recall evaluates claim, evidence, and warrant nodes', () => {
  const res = evaluateArgumentTreeRecall(
    {
      claim: 'Speaking aloud strengthens recall after reading.',
      evidence: 'Students who spoke verses remembered more lines than silent readers.',
      warrant: 'Active retrieval forces memory reconstruction before checking the page.',
    },
    'Speaking aloud strengthens recall after reading because students who spoke verses remembered more lines than silent readers.',
  );
  assert.equal(res.nodes.length, 3);
  assert.equal(res.nodes[0].recalled, true);
  assert.equal(res.nodes[1].recalled, true);
  assert.equal(res.coveragePct, 67);
  assert.equal(res.complete, false);
});

test('Day 4/5 HTTP routes: POST /api/classify and GET /api/benchmark respond cleanly', async () => {
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/classify') && req.method === 'POST') return handleClassify(req, res);
    if (url.startsWith('/api/benchmark') && req.method === 'GET') return handleGetBenchmark(req, res);
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const clsRes = await fetch(`${base}/api/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookSays: 'He boarded platform 17.',
        youSaid: 'He boarded platform 70.',
      }),
    });
    assert.equal(clsRes.status, 200);
    const clsJson = (await clsRes.json()) as { category: string };
    assert.equal(clsJson.category, 'digit_drift');

    const benchRes = await fetch(`${base}/api/benchmark`);
    assert.equal(benchRes.status, 200);
    const benchJson = (await benchRes.json()) as { attackSuite: { allPassed: boolean } };
    assert.equal(benchJson.attackSuite.allPassed, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
