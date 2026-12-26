import { useState } from 'react';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../packages/fixtures/index.ts';
import { Button, Card } from './components/kit/index.tsx';
import { Episodes } from './pages/Episodes.tsx';
import { HabitHome } from './pages/HabitHome.tsx';
import { Home } from './pages/Home.tsx';
import { ProofWall } from './pages/ProofWall.tsx';
import { Read } from './pages/Read.tsx';
import { Recall } from './pages/Recall.tsx';
import { Review } from './pages/Review.tsx';

export type RouteId =
  | 'home'
  | 'read'
  | 'recall'
  | 'habit'
  | 'episodes'
  | 'progress'
  | 'share'
  | 'proof'
  | 'settings'
  | 'ops'
  | 'benchmark';

const ROUTES: { id: RouteId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'read', label: 'Reader' },
  { id: 'recall', label: 'Returning' },
  { id: 'habit', label: 'Habit' },
  { id: 'episodes', label: 'Episodes' },
  { id: 'progress', label: 'Progress' },
  { id: 'share', label: 'Share' },
  { id: 'proof', label: 'Proof' },
  { id: 'settings', label: 'Settings' },
  { id: 'ops', label: 'Ops' },
  { id: 'benchmark', label: 'Benchmark' },
];

export function App() {
  const [route, setRoute] = useState<RouteId>('home');

  return (
    <div className="kb-shell">
      <header>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <strong style={{ fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-xl)' }}>
            Kitaab Band
          </strong>
          <span style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
            {FIXTURE_BOOK_ID} · {FIXTURE_LINES.length} lines
          </span>
        </div>
        <nav className="kb-nav" aria-label="Primary navigation">
          {ROUTES.map((r) => (
            <Button
              key={r.id}
              variant={route === r.id ? 'primary' : 'secondary'}
              onClick={() => setRoute(r.id)}
              aria-current={route === r.id ? 'page' : undefined}
            >
              {r.label}
            </Button>
          ))}
        </nav>
      </header>

      <main style={{ flex: 1 }}>
        {route === 'home' && <Home />}
        {route === 'read' && <Read />}
        {route === 'recall' && <Recall />}
        {route === 'habit' && <HabitHome onGoToEpisode={() => setRoute('episodes')} />}
        {route === 'proof' && <ProofWall />}
        {route === 'episodes' && <Episodes onGoToReturn={() => setRoute('recall')} />}
        {route === 'progress' && <Review />}
        {route === 'share' && <Card title="Share & Compare (Dec 27 / Dec 29)">Memory Fingerprint share card &amp; sourced comparison.</Card>}
        {route === 'settings' && <Card title="Settings">8-language UI, voices, Hinglish toggle, offline downloads.</Card>}
        {route === 'ops' && <Card title="Ops Dashboard">Latency p50/p95/p99, €/min, queue depth, WS drops.</Card>}
        {route === 'benchmark' && <Card title="Benchmark & Calibration">κ, ECE, false-amber / false-ink (Dec 29 harness).</Card>}
      </main>
    </div>
  );
}
