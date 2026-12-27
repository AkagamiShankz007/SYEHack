import type { IncomingMessage, ServerResponse } from 'node:http';
import { runBenchmarkHarness } from '../core/benchmark.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

/** GET /api/benchmark (F43 — measured naive-LLM vs Prism vs full benchmark report) */
export async function handleGetBenchmark(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  sendJson(res, 200, runBenchmarkHarness());
}
