import { useEffect, useState } from 'react';
import { Card, HonestState } from '../components/kit/index.tsx';
import { API_BASE } from '../lib/apiBase.ts';

interface MetricsBlock {
  n: number;
  ece: number;
  kappa: number;
  falseInkRate: number;
  falseAmberRate: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  latencyP99Ms: number;
  bins: Array<{ lower: number; upper: number; count: number; avgConfidence: number; avgAccuracy: number }>;
}

interface BenchmarkPayload {
  generatedAt: string;
  dataset: { tuningCount: number; testCount: number; books: string[] };
  naiveLlm: MetricsBlock;
  prism: MetricsBlock;
  full: MetricsBlock;
  attackSuite: {
    total: number;
    passed: number;
    failed: number;
    allPassed: boolean;
    cases: Array<{ id: string; name: string; passed: boolean; falseInkCount: number; details: string }>;
  };
  note: string;
}

export function Benchmark() {
  const [data, setData] = useState<BenchmarkPayload | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  async function load() {
    setStatus('loading');
    try {
      const res = await fetch(`${API_BASE}/api/benchmark`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as BenchmarkPayload);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (status === 'loading') {
    return <HonestState status="loading" message="Running benchmark harness via /api/benchmark..." />;
  }
  if (status === 'error' || !data) {
    return (
      <HonestState
        status="error"
        message="Benchmark endpoint unreachable. No unmeasured numbers are shown."
        onRetry={() => void load()}
      />
    );
  }

  const curveBins = data.full.bins.filter((b) => b.count > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Benchmark & Calibration">
        <div
          className="kb-mono"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '10px',
          }}
        >
          <div style={{ padding: '10px', borderRadius: 'var(--kb-radius)', background: 'var(--kb-bg-raised)' }}>
            <span style={{ fontSize: '10px', color: 'var(--kb-text-muted)', display: 'block' }}>COHEN&rsquo;S κ (full)</span>
            <strong style={{ fontSize: 'var(--kb-text-mono-lg)', color: 'var(--kb-accent-primary)' }}>{data.full.kappa.toFixed(3)}</strong>
          </div>
          <div style={{ padding: '10px', borderRadius: 'var(--kb-radius)', background: 'var(--kb-bg-raised)' }}>
            <span style={{ fontSize: '10px', color: 'var(--kb-text-muted)', display: 'block' }}>ECE (full)</span>
            <strong style={{ fontSize: 'var(--kb-text-mono-lg)', color: 'var(--kb-recall-ink)' }}>{data.full.ece.toFixed(3)}</strong>
          </div>
          <div style={{ padding: '10px', borderRadius: 'var(--kb-radius)', background: 'var(--kb-bg-raised)' }}>
            <span style={{ fontSize: '10px', color: 'var(--kb-text-muted)', display: 'block' }}>FALSE-AMBER</span>
            <strong style={{ fontSize: 'var(--kb-text-heading)', color: 'var(--kb-recall-amber)' }}>{data.full.falseAmberRate.toFixed(3)}</strong>
          </div>
          <div style={{ padding: '10px', borderRadius: 'var(--kb-radius)', background: 'var(--kb-bg-raised)' }}>
            <span style={{ fontSize: '10px', color: 'var(--kb-text-muted)', display: 'block' }}>FALSE-INK</span>
            <strong style={{ fontSize: 'var(--kb-text-heading)', color: data.full.falseInkRate === 0 ? 'var(--kb-accent-primary)' : 'var(--kb-state-error)' }}>
              {data.full.falseInkRate.toFixed(3)}
            </strong>
          </div>
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-muted)' }}>
          {data.note} (tuning: {data.dataset.tuningCount}, test: {data.dataset.testCount})
        </p>
      </Card>

      <Card title="Calibration curve (full pipeline)">
        {curveBins.length === 0 ? (
          <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>No populated bins yet.</p>
        ) : (
          <svg
            viewBox="0 0 240 140"
            style={{ width: '100%', height: 'auto', background: 'var(--kb-bg-raised)', borderRadius: 'var(--kb-radius)' }}
            aria-label="Calibration reliability curve"
          >
            <line x1="28" y1="116" x2="220" y2="16" stroke="var(--kb-border-subtle)" strokeDasharray="4 4" />
            <polyline
              fill="none"
              stroke="var(--kb-accent-primary)"
              strokeWidth="2.5"
              points={curveBins
                .map((b) => {
                  const x = 28 + b.avgConfidence * 192;
                  const y = 116 - b.avgAccuracy * 100;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(' ')}
            />
            {curveBins.map((b) => (
              <circle
                key={`${b.lower}-${b.upper}`}
                cx={28 + b.avgConfidence * 192}
                cy={116 - b.avgAccuracy * 100}
                r="4"
                fill="var(--kb-accent-primary)"
              />
            ))}
          </svg>
        )}
      </Card>

      <Card title="Offline Scorer Comparison (not live Prism)">
        <div style={{ overflowX: 'auto' }}>
          <table className="kb-mono" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--kb-text-mono)' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--kb-text-muted)', borderBottom: '1px solid var(--kb-border-subtle)' }}>
                <th style={{ padding: '6px 4px' }}>Metric</th>
                <th style={{ padding: '6px 4px' }}>Strawman*</th>
                <th style={{ padding: '6px 4px' }}>Offline</th>
                <th style={{ padding: '6px 4px', color: 'var(--kb-accent-primary)' }}>Offline+Guards</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['κ', data.naiveLlm.kappa.toFixed(3), data.prism.kappa.toFixed(3), data.full.kappa.toFixed(3)],
                ['ECE', data.naiveLlm.ece.toFixed(3), data.prism.ece.toFixed(3), data.full.ece.toFixed(3)],
                ['false-amber', data.naiveLlm.falseAmberRate.toFixed(3), data.prism.falseAmberRate.toFixed(3), data.full.falseAmberRate.toFixed(3)],
                ['false-ink', data.naiveLlm.falseInkRate.toFixed(3), data.prism.falseInkRate.toFixed(3), data.full.falseInkRate.toFixed(3)],
                ['p50 (ms)', data.naiveLlm.latencyP50Ms, data.prism.latencyP50Ms, data.full.latencyP50Ms],
                ['p95 (ms)', data.naiveLlm.latencyP95Ms, data.prism.latencyP95Ms, data.full.latencyP95Ms],
                ['p99 (ms)', data.naiveLlm.latencyP99Ms, data.prism.latencyP99Ms, data.full.latencyP99Ms],
              ].map(([label, a, b, c]) => (
                <tr key={String(label)} style={{ borderBottom: '1px solid var(--kb-border-subtle)' }}>
                  <td style={{ padding: '6px 4px', color: 'var(--kb-text-secondary)' }}>{label}</td>
                  <td style={{ padding: '6px 4px' }}>{a}</td>
                  <td style={{ padding: '6px 4px' }}>{b}</td>
                  <td style={{ padding: '6px 4px', color: 'var(--kb-accent-primary)', fontWeight: 600 }}>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`Attack suite (${data.attackSuite.passed}/${data.attackSuite.total} passed)`}>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {data.attackSuite.cases.map((c) => (
            <li
              key={c.id}
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--kb-radius)',
                border: `1px solid ${c.passed ? 'var(--kb-border-subtle)' : 'var(--kb-state-error)'}`,
                background: 'var(--kb-bg-raised)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <div>
                <div style={{ fontSize: 'var(--kb-text-body)', fontWeight: 600 }}>{c.name}</div>
                <div style={{ fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-muted)' }}>{c.details}</div>
              </div>
              <span
                className="kb-badge"
                style={{
                  color: c.passed ? 'var(--kb-accent-primary)' : 'var(--kb-state-error)',
                  borderColor: c.passed ? 'rgba(198,255,61,0.4)' : 'var(--kb-state-error)',
                }}
              >
                {c.passed ? 'PASS' : 'FAIL'}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
