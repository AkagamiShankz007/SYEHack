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

export function ProofWall() {
  const [report, setReport] = useState<RedTeamReport | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  async function runWall() {
    setStatus('loading');
    try {
      const res = await apiFetch<RedTeamReport>('/api/redteam');
      setReport(res);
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--kb-space-3)', flexWrap: 'wrap', gap: '8px' }}>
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
            <ul style={{ paddingLeft: '1.1rem', margin: 0, fontSize: 'var(--kb-text-xs)', maxHeight: '260px', overflowY: 'auto' }}>
              {report.cases.map((c) => (
                <li key={c.id}>
                  <strong>{c.id}</strong> [{c.category}] {c.title} &rarr; <code>{c.label}</code> ({c.passed ? 'PASS' : 'FAIL'})
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card title="Honesty & Weakness Card (Day 1)">
        <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
          We never claim &ldquo;first&rdquo;, &ldquo;only&rdquo;, or an unmeasured memory benefit. Every number below will be
          filled from Chiranth&rsquo;s Dec 29 double-blind benchmark run — never mocked or extrapolated.
        </p>
        <ul style={{ paddingLeft: '1.25rem', marginBottom: 0, fontSize: 'var(--kb-text-sm)' }}>
          <li><strong>Calibration (&kappa; / ECE):</strong> Pending Dec 29 benchmark run.</li>
          <li><strong>False-amber / false-ink rates:</strong> Pending Dec 29 benchmark run.</li>
          <li><strong>Known limits:</strong> Clearing browser storage resets anonymous device ID and local streak; noisy rooms degrade word-timing hesitation features.</li>
        </ul>
      </Card>

      <Card title="Engineering Notes & Citations">
        <ul style={{ paddingLeft: '1.25rem', marginBottom: 0, fontSize: 'var(--kb-text-sm)' }}>
          <li><strong>Frozen Prism thresholds:</strong> 0.85 / 0.75 / 0.90 / 0.50; disagreement &rarr; amber, never ink.</li>
          <li><strong>Stall &rarr; hint trigger:</strong> &ge; 5,000 ms pause; auxiliary hint models explicitly labelled.</li>
          <li><strong>Memory scheduler:</strong> Acoustic-weighted FSRS (`ts-fsrs`).</li>
        </ul>
      </Card>
    </div>
  );
}
