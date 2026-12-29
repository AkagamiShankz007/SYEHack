import { useState } from 'react';
import { Icon } from './components/Icon.tsx';
import type { UiLang } from './i18n/catalogue.ts';
import { stopAllAppAudio } from './lib/audioControl.ts';
import {
  loadJourneyProgress,
  markChapterCompleted,
  type JourneyNode,
} from './lib/journeyProgress.ts';
import { BookReader } from './pages/BookReader.tsx';
import { BooksShelf } from './pages/BooksShelf.tsx';
import { ChapterQuiz } from './pages/ChapterQuiz.tsx';
import { JourneyPath } from './pages/JourneyPath.tsx';
import { Play } from './pages/Play.tsx';
import { ProfileView, type LegacyRouteId } from './pages/ProfileView.tsx';
import { ReturnStory } from './pages/ReturnStory.tsx';
import { Settings } from './pages/Settings.tsx';
import { Try } from './pages/Try.tsx';
import { Ops } from './pages/Ops.tsx';

export type MainTab = 'path' | 'reader' | 'return' | 'play' | 'books' | 'me';

function NavIcon({ id }: { id: MainTab }) {
  const props = {
    className: 'kbj-nav-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (id) {
    case 'path':
      return (
        <svg {...props}>
          <circle cx="6" cy="18.5" r="2.2" />
          <circle cx="18" cy="5.5" r="2.2" />
          <path d="M8.2 18.5H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.8" />
        </svg>
      );
    case 'reader':
      return (
        <svg {...props}>
          <path d="M12 6.5A4.2 4.2 0 0 0 7.8 4H4.2A1.7 1.7 0 0 0 2.5 5.7v11.6A1.7 1.7 0 0 0 4.2 19h3.6A4.2 4.2 0 0 1 12 20.5" />
          <path d="M12 6.5A4.2 4.2 0 0 1 16.2 4h3.6a1.7 1.7 0 0 1 1.7 1.7v11.6a1.7 1.7 0 0 1-1.7 1.7h-3.6A4.2 4.2 0 0 0 12 20.5" />
          <path d="M12 6.5v14" />
        </svg>
      );
    case 'return':
      return (
        <svg {...props}>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2L3.5 8.2" />
          <path d="M3.5 3.5v4.7h4.7" />
        </svg>
      );
    case 'play':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M10 8.5l6 3.5-6 3.5z" />
        </svg>
      );
    case 'books':
      return (
        <svg {...props}>
          <path d="M4 19.5V5.5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v14" />
          <path d="M10.5 19.5V4.5a1 1 0 0 1 1-1H14a1 1 0 0 1 1 1v15" />
          <path d="M17.2 19.5l-1.5-11.8a1 1 0 0 1 .9-1.1l2.2-.3a1 1 0 0 1 1.1.9l1.5 12.3" />
          <path d="M3 19.5h19" />
        </svg>
      );
    case 'me':
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="3.8" />
          <path d="M4.8 19.5a7.2 7.2 0 0 1 14.4 0" />
        </svg>
      );
  }
}

const TABS: { id: MainTab; label: string }[] = [
  { id: 'path', label: 'Today' },
  { id: 'reader', label: 'Reader' },
  { id: 'return', label: 'Tell' },
  { id: 'play', label: 'Play' },
  { id: 'books', label: 'Books' },
  { id: 'me', label: 'Me' },
];

export function App() {
  const [tab, setTab] = useState<MainTab>('path');
  const [lang, setLang] = useState<UiLang>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  );
  const [progress, setProgress] = useState(() => loadJourneyProgress());
  const [activeChapter, setActiveChapter] = useState<{
    bookId: string;
    bookTitle: string;
    node: JourneyNode;
    startInQuiz: boolean;
  } | null>(null);
  const [legacyRoute, setLegacyRoute] = useState<LegacyRouteId | null>(null);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('kb-theme', next);
  }

  function switchTab(next: MainTab) {
    stopAllAppAudio();
    setProgress(loadJourneyProgress());
    setTab(next);
    window.scrollTo({ top: 0 });
  }

  if (activeChapter) {
    return (
      <ChapterQuiz
        bookId={activeChapter.bookId}
        bookTitle={activeChapter.bookTitle}
        node={activeChapter.node}
        lang={lang}
        hearts={0}
        startInQuiz={activeChapter.startInQuiz}
        onExit={() => setActiveChapter(null)}
        onComplete={(chapterId, earnedXp) => {
          const updated = markChapterCompleted(chapterId, earnedXp);
          setProgress(updated);
          setActiveChapter(null);
        }}
      />
    );
  }

  if (legacyRoute) {
    return (
      <div className="kbj-shell">
        <div className="kbj-topbar">
          <button
            type="button"
            className="kbj-icon-btn"
            aria-label="Back"
            onClick={() => setLegacyRoute(null)}
          >
            ←
          </button>
          <span style={{ fontWeight: 800, fontSize: '16px', textTransform: 'capitalize' }}>
            {legacyRoute === 'ops' ? 'Trace' : legacyRoute}
          </span>
          <button
            type="button"
            className="kbj-icon-btn"
            aria-label="Toggle theme"
            onClick={toggleTheme}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
        <main className="kbj-screen" style={{ paddingBottom: '32px' }}>
          {legacyRoute === 'try' && <Try />}
          {legacyRoute === 'settings' && <Settings />}
          {legacyRoute === 'ops' && <Ops />}
        </main>
      </div>
    );
  }

  return (
    <div className="kbj-shell">
      <header className="kbj-topbar">
        <div className="kbj-stats" style={{ alignItems: 'center' }}>
          <img
            src="/logo.jpg"
            alt="Kitaab Band"
            width={28}
            height={28}
            style={{ borderRadius: '7px', objectFit: 'cover', flexShrink: 0 }}
          />
          <span className="kbj-stat-pill" aria-label={`${progress.streakDays} day streak`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Icon name="fire" size={14} /> {progress.streakDays}d streak
          </span>
          <span className="kbj-stat-pill" aria-label={`${progress.xp} lines kept`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Icon name="star" size={14} /> {progress.xp} kept
          </span>
        </div>
        <button
          type="button"
          className="kbj-icon-btn"
          aria-label="Switch dark or light theme"
          onClick={toggleTheme}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
        </button>
      </header>

      <main style={{ flex: 1 }}>
        {tab === 'path' && (
          <JourneyPath
            progress={progress}
            onStartChapter={(bookId, bookTitle, node) => {
              stopAllAppAudio();
              setActiveChapter({ bookId, bookTitle, node, startInQuiz: false });
            }}
            onGoBooks={() => switchTab('books')}
          />
        )}
        {tab === 'reader' && (
          <BookReader
            lang={lang}
            onChangeLang={setLang}
            onQuizSection={() => {
              switchTab('return');
            }}
            onGoBooks={() => switchTab('books')}
          />
        )}
        {tab === 'return' && <ReturnStory />}
        {tab === 'play' && <Play />}
        {tab === 'books' && <BooksShelf onBookChosen={() => switchTab('reader')} />}
        {tab === 'me' && (
          <ProfileView
            progress={progress}
            lang={lang}
            theme={theme}
            onChangeLang={setLang}
            onToggleTheme={toggleTheme}
            onOpenLegacy={(r) => setLegacyRoute(r)}
          />
        )}
      </main>

      <nav className="kbj-bottom-nav" aria-label="Main navigation">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`kbj-nav-btn ${active ? 'kbj-nav-btn--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => switchTab(t.id)}
            >
              <NavIcon id={t.id} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
