export interface LatencySummary {
  count: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

export interface MetricsSnapshot {
  startedAt: string;
  uptimeMs: number;
  ingestCount: number;
  ingestErrors: number;
  markRequests: number;
  markErrors: number;
  wsConnections: number;
  wsDrops: number;
  sessionCount: number;
  queueDepth: number;
  inFlightMarks: number;
  estimatedEuroPerMin: number;
  latency: {
    ingest: LatencySummary;
    mark: LatencySummary;
    wsTick: LatencySummary;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function summarize(samples: number[]): LatencySummary {
  if (samples.length === 0) {
    return { count: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: Math.round(sorted[sorted.length - 1] * 100) / 100,
  };
}

const MAX_SAMPLES = 500;

class MetricsRegistry {
  private startedAtMs = Date.now();
  private startedAtIso = new Date(this.startedAtMs).toISOString();
  private ingestCount = 0;
  private ingestErrors = 0;
  private markRequests = 0;
  private markErrors = 0;
  private wsConnections = 0;
  private wsDrops = 0;
  private sessionCount = 0;
  private queueDepth = 0;
  private inFlightMarks = 0;
  private estimatedEuroPerMin = 0;
  private ingestLatencies: number[] = [];
  private markLatencies: number[] = [];
  private wsTickLatencies: number[] = [];

  private push(bucket: number[], ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    bucket.push(ms);
    if (bucket.length > MAX_SAMPLES) {
      bucket.shift();
    }
  }

  recordIngest(ms: number, ok: boolean): void {
    this.ingestCount += 1;
    if (!ok) this.ingestErrors += 1;
    this.push(this.ingestLatencies, ms);
  }

  recordMark(ms: number, ok: boolean): void {
    this.markRequests += 1;
    if (!ok) this.markErrors += 1;
    this.push(this.markLatencies, ms);
  }

  recordWsTick(ms: number): void {
    this.push(this.wsTickLatencies, ms);
  }

  recordWsConnect(): void {
    this.wsConnections += 1;
  }

  recordWsDrop(): void {
    this.wsDrops += 1;
  }

  setSessionCount(n: number): void {
    this.sessionCount = Math.max(0, n);
  }

  setQueueState(depth: number, inFlight: number): void {
    this.queueDepth = Math.max(0, depth);
    this.inFlightMarks = Math.max(0, inFlight);
  }

  setEstimatedEuroPerMin(rate: number): void {
    this.estimatedEuroPerMin = Math.max(0, Math.round(rate * 10000) / 10000);
  }

  snapshot(): MetricsSnapshot {
    return {
      startedAt: this.startedAtIso,
      uptimeMs: Math.max(0, Date.now() - this.startedAtMs),
      ingestCount: this.ingestCount,
      ingestErrors: this.ingestErrors,
      markRequests: this.markRequests,
      markErrors: this.markErrors,
      wsConnections: this.wsConnections,
      wsDrops: this.wsDrops,
      sessionCount: this.sessionCount,
      queueDepth: this.queueDepth,
      inFlightMarks: this.inFlightMarks,
      estimatedEuroPerMin: this.estimatedEuroPerMin,
      latency: {
        ingest: summarize(this.ingestLatencies),
        mark: summarize(this.markLatencies),
        wsTick: summarize(this.wsTickLatencies),
      },
    };
  }

  reset(): void {
    this.startedAtMs = Date.now();
    this.startedAtIso = new Date(this.startedAtMs).toISOString();
    this.ingestCount = 0;
    this.ingestErrors = 0;
    this.markRequests = 0;
    this.markErrors = 0;
    this.wsConnections = 0;
    this.wsDrops = 0;
    this.sessionCount = 0;
    this.queueDepth = 0;
    this.inFlightMarks = 0;
    this.estimatedEuroPerMin = 0;
    this.ingestLatencies = [];
    this.markLatencies = [];
    this.wsTickLatencies = [];
  }
}

export const metrics = new MetricsRegistry();
