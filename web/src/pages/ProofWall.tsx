import { Card } from '../components/kit/index.tsx';

export function ProofWall() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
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
