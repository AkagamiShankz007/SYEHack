import { metrics } from './metrics.ts';

export type QueuePriority = 'demo' | 'normal';

interface QueueJob<T> {
  priority: QueuePriority;
  enqueuedAt: number;
  seq: number;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

/**
 * Concurrency-bounded priority queue for /api/mark calls:
 * - maxConcurrency <= 3 in flight (per Akhilesh Day 1 brief)
 * - demo-lane jobs always dequeue before normal jobs (FIFO within same priority)
 * - reports queue depth and latency to metrics registry
 */
export class MarkPriorityQueue {
  private readonly maxConcurrency: number;
  private readonly demoQueue: QueueJob<unknown>[] = [];
  private readonly normalQueue: QueueJob<unknown>[] = [];
  private inFlight = 0;
  private seq = 0;

  constructor(maxConcurrency = 3) {
    this.maxConcurrency = Math.max(1, Math.min(3, maxConcurrency));
  }

  get depth(): number {
    return this.demoQueue.length + this.normalQueue.length;
  }

  get activeCount(): number {
    return this.inFlight;
  }

  enqueue<T>(run: () => Promise<T>, priority: QueuePriority = 'normal'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job: QueueJob<unknown> = {
        priority,
        enqueuedAt: Date.now(),
        seq: (this.seq += 1),
        run: run as () => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      };
      if (priority === 'demo') {
        this.demoQueue.push(job);
      } else {
        this.normalQueue.push(job);
      }
      metrics.setQueueState(this.depth, this.inFlight);
      this.drain();
    });
  }

  private next(): QueueJob<unknown> | undefined {
    if (this.demoQueue.length > 0) return this.demoQueue.shift();
    return this.normalQueue.shift();
  }

  private drain(): void {
    while (this.inFlight < this.maxConcurrency) {
      const job = this.next();
      if (!job) break;
      this.inFlight += 1;
      metrics.setQueueState(this.depth, this.inFlight);

      const startedAt = performance.now();
      Promise.resolve()
        .then(() => job.run())
        .then(
          (value) => {
            metrics.recordMark(performance.now() - startedAt, true);
            job.resolve(value);
          },
          (err) => {
            metrics.recordMark(performance.now() - startedAt, false);
            job.reject(err);
          },
        )
        .finally(() => {
          this.inFlight -= 1;
          metrics.setQueueState(this.depth, this.inFlight);
          this.drain();
        });
    }
  }
}

export const markQueue = new MarkPriorityQueue(3);
