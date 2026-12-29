import { useEffect, useState } from 'react';
import { FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState } from '../components/kit/index.tsx';

import { API_BASE } from '../lib/apiBase.ts';

interface LatencySummary {
  count: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

interface MetricsPayload {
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

interface BenchmarkSummary {
  full?: {
    kappa?: number;
    ece?: number;
    falseAmberRate?: number;
    falseInkRate?: number;
  };
}

/**
 * F45 + F29, Live Ops dashboard reading /api/metrics, Chiranth's /api/benchmark,
 * and offering a one-tap deterministic replay verification button.
 */
export function Ops() {
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkSummary | null>(null);
  const [replayStatus, setReplayStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setError(null);
    try {
      const [mRes, bRes] = await Promise.all([
        fetch(`${API_BASE}/api/metrics`),
        fetch(`${API_BASE}/api/benchmark`).catch(() => null),
      ]);
      if (!mRes.ok) {
        setError(`Metrics returned HTTP ${mRes.status}`);
        return;
      }
      setMetrics((await mRes.json()) as MetricsPayload);
      if (bRes && bRes.ok) {
        setBenchmark((await bRes.json()) as BenchmarkSummary);
      }
    } catch {
      setError('Metrics endpoint unreachable.');
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function runReplayCheck() {
    setReplayStatus('Running deterministic replay...');
    try {
      const sample = FIXTURE_LINES.slice(0, 3).map((line) => ({ line, answer: line.text }));
      const res = await fetch(`${API_BASE}/api/replay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turns: sample, runs: 3 }),
      });
      if (!res.ok) {
        setReplayStatus(`Replay failed (HTTP ${res.status})`);
        return;
      }
      const data = (await res.json()) as { deterministic: boolean; runs: number; hashes: string[] };
      setReplayStatus(
        data.deterministic
          ? `PASS: ${data.runs} runs produced byte-identical hash ${data.hashes[0]?.slice(0, 12)}`
          : 'FAIL: non-deterministic hashes detected',
      );
    } catch {
      setReplayStatus('Replay endpoint unreachable.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Ops Dashboard (F45 · F29)">
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button variant="secondary" onClick={() => void refresh()}>
            Refresh metrics
          </Button>
          <Button onClick={() => void runReplayCheck()}>
            Verify replay determinism
          </Button>
        </div>
        {replayStatus ? (
          <p style={{ margin: '0.75rem 0 0', fontSize: 'var(--kb-text-xs)' }}>
            <code>{replayStatus}</code>
          </p>
        ) : null}
      </Card>

      {error ? <HonestState status="error" message={error} /> : null}
      {!metrics && !error ? <HonestState status="loading" message="Loading live metrics..." /> : null}

      {metrics ? (
        <>
          <Card title="Live counters">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.6rem', fontSize: 'var(--kb-text-sm)' }}>
              <div>Ingests: <strong>{metrics.ingestCount}</strong> ({metrics.ingestErrors} err)</div>
              <div>Marks: <strong>{metrics.markRequests}</strong> ({metrics.markErrors} err)</div>
              <div>Queue depth: <strong className="kb-mono">{metrics.queueDepth}</strong></div>
              <div>In-flight: <strong className="kb-mono">{metrics.inFlightMarks}</strong> <span style={{ fontSize: '10px', color: 'var(--kb-text-muted)' }}>(≤ 3 in flight)</span></div>
              <div>Sessions: <strong>{metrics.sessionCount}</strong></div>
              <div>WS drops: <strong>{metrics.wsDrops}</strong></div>
              <div>Cost: <strong>€{metrics.estimatedEuroPerMin.toFixed(4)}/min</strong></div>
            </div>
          </Card>

          <Card title="Latency (p50 / p95 / p99)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 'var(--kb-text-xs)' }}>
              <div>
                <strong>Ingest:</strong> {metrics.latency.ingest.p50Ms} / {metrics.latency.ingest.p95Ms} / {metrics.latency.ingest.p99Ms} ms (n={metrics.latency.ingest.count})
              </div>
              <div>
                <strong>Mark:</strong> {metrics.latency.mark.p50Ms} / {metrics.latency.mark.p95Ms} / {metrics.latency.mark.p99Ms} ms (n={metrics.latency.mark.count})
              </div>
              <div>
                <strong>WS tick:</strong> {metrics.latency.wsTick.p50Ms} / {metrics.latency.wsTick.p95Ms} / {metrics.latency.wsTick.p99Ms} ms (n={metrics.latency.wsTick.count})
              </div>
            </div>
          </Card>
        </>
      ) : null}

      {benchmark?.full ? (
        <Card title="Calibration ledger (Chiranth benchmark)">
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: 'var(--kb-text-xs)' }}>
            <span>κ: <strong>{benchmark.full.kappa ?? 'n/a'}</strong></span>
            <span>ECE: <strong>{benchmark.full.ece ?? 'n/a'}</strong></span>
            <span>false-amber: <strong>{benchmark.full.falseAmberRate ?? 'n/a'}</strong></span>
            <span>false-ink: <strong>{benchmark.full.falseInkRate ?? 'n/a'}</strong></span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
