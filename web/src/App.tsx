import { useState } from 'react';
import { Icon } from './components/Icon.tsx';
import type { UiLang } from './i18n/catalogue.ts';
import { stopAllAppAudio } from './lib/audioControl.ts';
import {
  loadJourneyProgress,
  markChapterCompleted,
  type JourneyNode,
} from './lib/journeyProgress.ts';
import { Benchmark } from './pages/Benchmark.tsx';
import { BookReader } from './pages/BookReader.tsx';
import { BooksShelf } from './pages/BooksShelf.tsx';
import { ChapterQuiz } from './pages/ChapterQuiz.tsx';
import { Episodes } from './pages/Episodes.tsx';
import { HabitHome } from './pages/HabitHome.tsx';
import { JourneyPath } from './pages/JourneyPath.tsx';
import { Play } from './pages/Play.tsx';
import { ProfileView, type LegacyRouteId } from './pages/ProfileView.tsx';
import { ProofWall } from './pages/ProofWall.tsx';
import { ReturnStory } from './pages/ReturnStory.tsx';
import { Review } from './pages/Review.tsx';
import { Settings } from './pages/Settings.tsx';
import { ShareCompare } from './pages/ShareCompare.tsx';
import { Try } from './pages/Try.tsx';
import { Ops } from './pages/Ops.tsx';

export type MainTab = 'path' | 'reader' | 'return' | 'play' | 'books' | 'me';

function NavIcon({ id }: { id: MainTab }) {
  switch (id) {
    case 'path':
      return <Icon name="nav-today" size={24} />;
    case 'reader':
      return <Icon name="nav-reader" size={24} />;
    case 'return':
      return <Icon name="nav-tell" size={24} />;
    case 'play':
      return <Icon name="nav-play" size={24} />;
    case 'books':
      return <Icon name="nav-books" size={24} />;
    case 'me':
      return <Icon name="nav-me" size={24} />;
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
          {legacyRoute === 'episodes' && <Episodes onGoToReturn={() => { setLegacyRoute(null); switchTab('return'); }} />}
          {legacyRoute === 'progress' && <Review />}
          {legacyRoute === 'share' && <ShareCompare />}
          {legacyRoute === 'proof' && <ProofWall />}
          {legacyRoute === 'benchmark' && <Benchmark />}
          {legacyRoute === 'habit' && <HabitHome onGoToEpisode={() => setLegacyRoute('episodes')} />}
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
            src="/logo.png"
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
