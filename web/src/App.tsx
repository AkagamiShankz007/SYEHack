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
import { Try } from './pages/Try.tsx';

export type RouteId =
  | 'home'
  | 'read'
  | 'recall'
  | 'habit'
  | 'progress'
  | 'episodes'
  | 'share'
  | 'proof'
  | 'try'
  | 'settings'
  | 'ops'
  | 'benchmark';

const BOTTOM_TABS: { id: RouteId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'read', label: 'Reader' },
  { id: 'recall', label: 'Returning' },
  { id: 'habit', label: 'Habit' },
  { id: 'progress', label: 'Progress' },
];

/* 24x24 stroke paths, drawn in the tab's current colour. */
const TAB_ICONS: Partial<Record<RouteId, string>> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  read: 'M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1zm0 0v14',
  recall: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  habit: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 2-2 0-6 2-9z',
  progress: 'M12 3a9 9 0 1 0 9 9h-9V3zm4 0a9 9 0 0 1 5 5h-5V3z',
};

const MENU_ROUTES: { id: RouteId; label: string; desc: string }[] = [
  { id: 'try', label: 'Try', desc: 'Try to fool the judge' },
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
        {route === 'try' && <Try />}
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
              <svg className="kb-tab-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d={TAB_ICONS[tab.id]} />
              </svg>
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
