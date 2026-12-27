import { MarkPriorityQueue } from './markQueue.ts';

export interface StressReport {
  totalSessions: number;
  demoSessions: number;
  normalSessions: number;
  maxConcurrencyObserved: number;
  maxConcurrencyAllowed: number;
  demoAvgWaitMs: number;
  normalAvgWaitMs: number;
  demoP95WaitMs: number;
  normalP95WaitMs: number;
  demoPrioritized: boolean;
  totalDurationMs: number;
  measuredAt: string;
}

function p95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round((values.reduce((s, n) => s + n, 0) / values.length) * 100) / 100;
}

/**
 * F51 — 15-session concurrency stress test + demo-lane priority proof.
 * Uses MarkPriorityQueue(3) so <=3 jobs run in flight and demo jobs jump ahead of queued normal jobs.
 */
export async function runConcurrencyStress(
  totalSessions = 15,
  workMs = 15,
): Promise<StressReport> {
  const queue = new MarkPriorityQueue(3);
  const startedAt = performance.now();
  let active = 0;
  let maxObserved = 0;

  const demoWaits: number[] = [];
  const normalWaits: number[] = [];
  const tasks: Promise<void>[] = [];

  for (let i = 0; i < totalSessions; i += 1) {
    // Queue 12 normal background sessions first, then 3 demo-lane sessions while queue is saturated.
    const isDemo = i >= totalSessions - 3;
    const enqueued = performance.now();
    const task = queue.enqueue(async () => {
      const wait = performance.now() - enqueued;
      if (isDemo) demoWaits.push(wait);
      else normalWaits.push(wait);

      active += 1;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((r) => setTimeout(r, workMs));
      active -= 1;
    }, isDemo ? 'demo' : 'normal');
    tasks.push(task);
  }

  await Promise.all(tasks);

  const demoAvgWaitMs = avg(demoWaits);
  const normalAvgWaitMs = avg(normalWaits);
  const demoP95WaitMs = p95(demoWaits);
  const normalP95WaitMs = p95(normalWaits);

  return {
    totalSessions,
    demoSessions: demoWaits.length,
    normalSessions: normalWaits.length,
    maxConcurrencyObserved: maxObserved,
    maxConcurrencyAllowed: 3,
    demoAvgWaitMs,
    normalAvgWaitMs,
    demoP95WaitMs,
    normalP95WaitMs,
    demoPrioritized: demoAvgWaitMs <= normalAvgWaitMs,
    totalDurationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    measuredAt: new Date().toISOString(),
  };
}
