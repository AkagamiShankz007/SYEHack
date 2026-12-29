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
      return <Icon name="nav-spot" size={24} />;
    case 'books':
      return <Icon name="nav-books" size={24} />;
    case 'me':
      return <Icon name="nav-me" size={24} />;
  }
}

type StatInfoId = 'streak' | 'exp';

const STAT_INFO: Record<StatInfoId, { title: string; icon: 'fire' | 'star'; body: string; tip: string }> = {
  streak: {
    title: 'Daily Streak',
    icon: 'fire',
    body: 'Days in a row you read or retold a story.',
    tip: 'Finish one short recall each day to keep it going.',
  },
  exp: {
    title: 'Experience (exp)',
    icon: 'star',
    body: 'Earned every time you keep lines during recall or finish a chapter.',
    tip: 'Higher exp tracks how much you actually remember.',
  },
};

const TABS: { id: MainTab; label: string }[] = [
  { id: 'path', label: 'Path' },
  { id: 'reader', label: 'Reader' },
  { id: 'return', label: 'Tell' },
  { id: 'play', label: 'Spot' },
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
  const [statModal, setStatModal] = useState<StatInfoId | null>(null);
  const [readerPartIdx, setReaderPartIdx] = useState(0);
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
          <button
            type="button"
            className="kbj-stat-pill"
            aria-label={`${progress.streakDays} day streak — tap for info`}
            onClick={() => setStatModal('streak')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            <Icon name="fire" size={14} /> {progress.streakDays}d
          </button>
          <button
            type="button"
            className="kbj-stat-pill"
            aria-label={`${progress.xp} exp — tap for info`}
            onClick={() => setStatModal('exp')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            <Icon name="star" size={14} /> {progress.xp} exp
          </button>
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
            onStartChapter={(_bookId, _bookTitle, node) => {
              setReaderPartIdx(node.index);
              switchTab('reader');
            }}
            onGoBooks={() => switchTab('books')}
          />
        )}
        {tab === 'reader' && (
          <BookReader
            lang={lang}
            initialPartIdx={readerPartIdx}
            onChangeLang={setLang}
            onQuizSection={() => {
              switchTab('return');
            }}
            onGoBooks={() => switchTab('books')}
          />
        )}
        {tab === 'return' && <ReturnStory />}
        {tab === 'play' && <Play lang={lang} onChangeLang={setLang} />}
        {tab === 'books' && <BooksShelf lang={lang} onBookChosen={() => { setReaderPartIdx(0); switchTab('reader'); }} />}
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

      {statModal ? (
        <div
          className="kbj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={STAT_INFO[statModal].title}
          onClick={() => setStatModal(null)}
        >
          <div className="kbj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Icon name={STAT_INFO[statModal].icon} size={28} />
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800 }}>
                {STAT_INFO[statModal].title}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.45 }}>
              {STAT_INFO[statModal].body}
            </p>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--kb-text-secondary)', lineHeight: 1.4 }}>
              {STAT_INFO[statModal].tip}
            </p>
            <button type="button" className="kbj-btn" style={{ minHeight: '46px' }} onClick={() => setStatModal(null)}>
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
