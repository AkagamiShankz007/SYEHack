import { useState } from 'react';
import { FIXTURE_BOOK_ID, FIXTURE_LINES } from '../../packages/fixtures/index.ts';
import { Button, Sheet } from './components/kit/index.tsx';
import { getActiveBook } from './lib/activeBook.ts';
import { Benchmark } from './pages/Benchmark.tsx';
import { Episodes } from './pages/Episodes.tsx';
import { HabitHome } from './pages/HabitHome.tsx';
import { Home } from './pages/Home.tsx';
import { Ops } from './pages/Ops.tsx';
import { ProofWall } from './pages/ProofWall.tsx';
import { Read } from './pages/Read.tsx';
import { Recall } from './pages/Recall.tsx';
import { Review } from './pages/Review.tsx';
import { Settings } from './pages/Settings.tsx';
import { ShareCompare } from './pages/ShareCompare.tsx';

export type RouteId =
  | 'home'
  | 'read'
  | 'recall'
  | 'habit'
  | 'progress'
  | 'episodes'
  | 'share'
  | 'proof'
  | 'settings'
  | 'ops'
  | 'benchmark';

const BOTTOM_TABS: { id: RouteId; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '⌂' },
  { id: 'read', label: 'Reader', icon: '▤' },
  { id: 'recall', label: 'Returning', icon: '◎' },
  { id: 'habit', label: 'Habit', icon: '◆' },
  { id: 'progress', label: 'Progress', icon: '▥' },
];

const MENU_ROUTES: { id: RouteId; label: string; desc: string }[] = [
  { id: 'episodes', label: 'Episodes', desc: 'Chapter strip & recaps' },
  { id: 'share', label: 'Share', desc: 'Fingerprint card & reel' },
  { id: 'proof', label: 'Proof Wall', desc: '24 red-team attacks' },
  { id: 'settings', label: 'Settings', desc: 'Language, voices, export' },
  { id: 'ops', label: 'Ops', desc: 'Latency, queue, replay' },
  { id: 'benchmark', label: 'Benchmark', desc: 'κ, ECE & comparison' },
];

export function App() {
  const [route, setRoute] = useState<RouteId>('home');
  const [menuOpen, setMenuOpen] = useState(false);

  const active = getActiveBook();
  const headerBookId = active?.bookId ?? FIXTURE_BOOK_ID;
  const headerLineCount = active?.lines.length ?? FIXTURE_LINES.length;
  const isMenuRoute = MENU_ROUTES.some((r) => r.id === route);

  function go(next: RouteId) {
    setRoute(next);
    setMenuOpen(false);
  }

  return (
    <div className="kb-shell">
      <header className="kb-header">
        <div className="kb-brand">
          <span className="kb-brand-title">Kitaab Band</span>
          <span className="kb-brand-sub">
            {headerBookId} · {headerLineCount} lines
          </span>
        </div>
        <Button
          variant={isMenuRoute ? 'primary' : 'secondary'}
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
        >
          {isMenuRoute ? MENU_ROUTES.find((r) => r.id === route)?.label : 'Menu'}
        </Button>
      </header>

      <main style={{ flex: 1 }}>
        {route === 'home' && <Home />}
        {route === 'read' && <Read />}
        {route === 'recall' && <Recall />}
        {route === 'habit' && <HabitHome onGoToEpisode={() => go('episodes')} />}
        {route === 'progress' && <Review />}
        {route === 'episodes' && <Episodes onGoToReturn={() => go('recall')} />}
        {route === 'share' && <ShareCompare />}
        {route === 'proof' && <ProofWall />}
        {route === 'settings' && <Settings />}
        {route === 'ops' && <Ops />}
        {route === 'benchmark' && <Benchmark />}
      </main>

      <nav className="kb-bottom-nav" aria-label="Primary navigation">
        {BOTTOM_TABS.map((tab) => {
          const activeTab = route === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`kb-tab-btn ${activeTab ? 'kb-tab-btn--active' : ''}`}
              onClick={() => go(tab.id)}
              aria-current={activeTab ? 'page' : undefined}
            >
              <span className="kb-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="More screens">
        <div className="kb-menu-grid">
          {MENU_ROUTES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`kb-btn ${route === item.id ? '' : 'kb-btn--secondary'}`}
              style={{
                borderRadius: 'var(--kb-radius)',
                minHeight: '64px',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '10px 12px',
                textAlign: 'left',
              }}
              onClick={() => go(item.id)}
            >
              <span style={{ fontWeight: 700, fontSize: 'var(--kb-text-label)' }}>{item.label}</span>
              <span
                style={{
                  fontSize: 'var(--kb-text-caption)',
                  fontWeight: 400,
                  opacity: 0.78,
                }}
              >
                {item.desc}
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
