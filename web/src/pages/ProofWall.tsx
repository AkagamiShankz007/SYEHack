import { useEffect, useState } from 'react';
import { Button, Card, HonestState } from '../components/kit/index.tsx';
import { apiFetch } from '../lib/api.ts';

interface RedTeamReport {
  total: number;
  passed: number;
  failed: number;
  cases: {
    id: string;
    category: string;
    title: string;
    label: 'ink' | 'amber' | 'null';
    prob: number;
    passed: boolean;
  }[];
}

interface BenchmarkSummary {
  naiveLlm: { kappa: number; ece: number; falseInkRate: number; falseAmberRate: number };
  full: { kappa: number; ece: number; falseInkRate: number; falseAmberRate: number };
}

export function ProofWall() {
  const [report, setReport] = useState<RedTeamReport | null>(null);
  const [bench, setBench] = useState<BenchmarkSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  async function runWall() {
    setStatus('loading');
    try {
      const [res, benchRes] = await Promise.all([
        apiFetch<RedTeamReport>('/api/redteam'),
        apiFetch<BenchmarkSummary>('/api/benchmark').catch(() => null),
      ]);
      setReport(res);
      setBench(benchRes);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  useEffect(() => {
    void runWall();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Red-Team Wall (24 Injection & Gaming Cases)">
        {status === 'loading' ? (
          <HonestState status="loading" message="Running 24 adversarial cases through arbitration..." />
        ) : status === 'error' || !report ? (
          <HonestState
            status="error"
            message="Could not reach /api/redteam. Live pass/fail requires the server runner."
            onRetry={() => void runWall()}
          />
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span className="kb-badge">
                {report.passed}/{report.total} passed · {report.failed} failed
              </span>
              {report.failed === 0 && report.cases.every((c) => c.label !== 'ink') ? (
                <span className="kb-badge" style={{ color: 'var(--kb-accent-primary)', borderColor: 'rgba(198,255,61,0.4)' }}>
                  0 false ink
                </span>
              ) : null}
              <Button variant="secondary" onClick={() => void runWall()}>
                Re-run 24 cases
              </Button>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '280px', overflowY: 'auto' }}>
              {report.cases.map((c) => (
                <li
                  key={c.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--kb-radius-sm)',
                    background: 'var(--kb-bg-raised)',
                    border: `1px solid ${c.passed ? 'var(--kb-border-subtle)' : 'var(--kb-state-error)'}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: 'var(--kb-text-caption)',
                  }}
                >
                  <span>
                    <strong className="kb-mono">{c.id}</strong> [{c.category}] {c.title} → <code className="kb-mono">{c.label}</code>
                  </span>
                  <span
                    className="kb-mono"
                    style={{
                      fontWeight: 700,
                      color: c.passed ? 'var(--kb-accent-primary)' : 'var(--kb-state-error)',
                    }}
                  >
                    {c.passed ? 'PASS' : 'FAIL'}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card title="Offline Scorer vs Strawman (not live Prism)">
        {!bench ? (
          <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-muted)' }}>
            Connect to `/api/benchmark` to view offline harness numbers. No numbers are hardcoded.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--kb-radius)', border: '1px solid var(--kb-state-error)', background: 'var(--kb-state-error-bg)' }}>
              <div className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-state-error)', fontWeight: 700 }}>STRAWMAN (SYNTHETIC)</div>
              <div className="kb-mono" style={{ marginTop: '6px', fontSize: 'var(--kb-text-mono)' }}>
                κ: {bench.naiveLlm.kappa.toFixed(3)}<br />
                ECE: {bench.naiveLlm.ece.toFixed(3)}<br />
                false-ink: {bench.naiveLlm.falseInkRate.toFixed(3)}
              </div>
            </div>
            <div style={{ padding: '12px', borderRadius: 'var(--kb-radius)', border: '1px solid var(--kb-accent-primary)', background: 'rgba(198,255,61,0.08)' }}>
              <div className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-accent-primary)', fontWeight: 700 }}>OFFLINE + GUARDS</div>
              <div className="kb-mono" style={{ marginTop: '6px', fontSize: 'var(--kb-text-mono)' }}>
                κ: {bench.full.kappa.toFixed(3)}<br />
                ECE: {bench.full.ece.toFixed(3)}<br />
                false-ink: {bench.full.falseInkRate.toFixed(3)}
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card title="What this can't do yet">
        <ul style={{ paddingLeft: '18px', margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <li>We never claim &ldquo;first&rdquo;, &ldquo;only&rdquo;, or an unmeasured memory benefit.</li>
          <li>Live microphone STT, Bulbul v4 playback, Document AI OCR, and remote Prism scoring require a server-side <code>SARVAM_API_KEY</code>.</li>
          <li>Clearing browser storage resets anonymous device ID and local offline queue.</li>
          <li>Noisy rooms degrade acoustic hesitation word-timing features.</li>
        </ul>
      </Card>
    </div>
  );
}
