import { useState } from 'react';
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
import { Ops } from './pages/Ops.tsx';
import { ProfileView, type LegacyRouteId } from './pages/ProfileView.tsx';
import { ProofWall } from './pages/ProofWall.tsx';
import { Read } from './pages/Read.tsx';
import { Recall } from './pages/Recall.tsx';
import { ReturnStory } from './pages/ReturnStory.tsx';
import { Review } from './pages/Review.tsx';
import { Settings } from './pages/Settings.tsx';
import { ShareCompare } from './pages/ShareCompare.tsx';
import { Try } from './pages/Try.tsx';

export type MainTab = 'path' | 'reader' | 'return' | 'books' | 'me';
type StatInfoId = 'streak' | 'xp' | 'hearts';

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
      // Winding path with start dot and destination pin
      return (
        <svg {...props}>
          <circle cx="6" cy="18.5" r="2.2" />
          <circle cx="18" cy="5.5" r="2.2" />
          <path d="M8.2 18.5H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.8" />
        </svg>
      );
    case 'reader':
      // Symmetrical rounded open book with center spine notch
      return (
        <svg {...props}>
          <path d="M12 6.5A4.2 4.2 0 0 0 7.8 4H4.2A1.7 1.7 0 0 0 2.5 5.7v11.6A1.7 1.7 0 0 0 4.2 19h3.6A4.2 4.2 0 0 1 12 20.5" />
          <path d="M12 6.5A4.2 4.2 0 0 1 16.2 4h3.6a1.7 1.7 0 0 1 1.7 1.7v11.6a1.7 1.7 0 0 1-1.7 1.7h-3.6A4.2 4.2 0 0 0 12 20.5" />
          <path d="M12 6.5v14" />
        </svg>
      );
    case 'return':
      // Circular return arrow (same as reference)
      return (
        <svg {...props}>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2L3.5 8.2" />
          <path d="M3.5 3.5v4.7h4.7" />
        </svg>
      );
    case 'books':
      // Books on a shelf (two upright + one leaning)
      return (
        <svg {...props}>
          <path d="M4 19.5V5.5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v14" />
          <path d="M10.5 19.5V4.5a1 1 0 0 1 1-1H14a1 1 0 0 1 1 1v15" />
          <path d="M17.2 19.5l-1.5-11.8a1 1 0 0 1 .9-1.1l2.2-.3a1 1 0 0 1 1.1.9l1.5 12.3" />
          <path d="M3 19.5h19" />
        </svg>
      );
    case 'me':
      // Simple profile head & shoulders
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="3.8" />
          <path d="M4.8 19.5a7.2 7.2 0 0 1 14.4 0" />
        </svg>
      );
  }
}

const TABS: { id: MainTab; label: string }[] = [
  { id: 'path', label: 'Path' },
  { id: 'reader', label: 'Reader' },
  { id: 'return', label: 'Return' },
  { id: 'books', label: 'Books' },
  { id: 'me', label: 'Me' },
];

const STAT_INFO: Record<
  StatInfoId,
  { emoji: string; title: string; meaning: string; importance: string; action: string }
> = {
  streak: {
    emoji: '🔥',
    title: 'Reading Streak',
    meaning: 'How many days in a row you have read or finished a short quiz.',
    importance: 'Even 5 minutes a day builds a lasting reading habit and helps ideas stick longer.',
    action: 'Finish one chapter or quiz today to keep your flame glowing tomorrow!',
  },
  xp: {
    emoji: '⭐',
    title: 'Experience Points (XP)',
    meaning: 'Points you earn every time you finish reading a chapter and answer its quiz.',
    importance: 'Tracks how much real reading progress you have made — every 100 XP levels you up.',
    action: 'Read a part in Reader and tap "Quiz me!" to earn +30 XP.',
  },
  hearts: {
    emoji: '❤️',
    title: 'Focus Hearts',
    meaning: 'Friendly energy tokens that remind you to slow down and read carefully.',
    importance: 'Reading calmly beats rushing — taking a moment to reflect makes remembering effortless.',
    action: 'Take your time with each chapter; you refill hearts automatically each day.',
  },
};

export function App() {
  const [tab, setTab] = useState<MainTab>('path');
  const [lang, setLang] = useState<UiLang>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  );
  const [progress, setProgress] = useState(() => loadJourneyProgress());
  const [statModal, setStatModal] = useState<StatInfoId | null>(null);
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
        hearts={progress.hearts}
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
            {legacyRoute}
          </span>
          <button
            type="button"
            className="kbj-icon-btn"
            aria-label="Toggle theme"
            onClick={toggleTheme}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
        <main className="kbj-screen" style={{ paddingBottom: '32px' }}>
          {legacyRoute === 'read' && <Read />}
          {legacyRoute === 'recall' && <Recall />}
          {legacyRoute === 'habit' && <HabitHome onGoToEpisode={() => setLegacyRoute('episodes')} />}
          {legacyRoute === 'episodes' && <Episodes onGoToReturn={() => setLegacyRoute('recall')} />}
          {legacyRoute === 'progress' && <Review />}
          {legacyRoute === 'share' && <ShareCompare />}
          {legacyRoute === 'proof' && <ProofWall />}
          {legacyRoute === 'try' && <Try />}
          {legacyRoute === 'settings' && <Settings />}
          {legacyRoute === 'ops' && <Ops />}
          {legacyRoute === 'benchmark' && <Benchmark />}
        </main>
      </div>
    );
  }

  const info = statModal ? STAT_INFO[statModal] : null;

  return (
    <div className="kbj-shell">
      <header className="kbj-topbar">
        <div className="kbj-stats">
          <button
            type="button"
            className="kbj-stat-pill"
            aria-label={`Streak ${progress.streakDays} days — tap to learn more`}
            onClick={() => setStatModal('streak')}
          >
            🔥 {progress.streakDays}
          </button>
          <button
            type="button"
            className="kbj-stat-pill"
            aria-label={`${progress.xp} XP — tap to learn more`}
            onClick={() => setStatModal('xp')}
          >
            ⭐ {progress.xp}
          </button>
          <button
            type="button"
            className="kbj-stat-pill"
            aria-label={`${progress.hearts} hearts — tap to learn more`}
            onClick={() => setStatModal('hearts')}
          >
            ❤️ {progress.hearts}
          </button>
        </div>
        <button
          type="button"
          className="kbj-icon-btn"
          aria-label="Switch dark or light paper look"
          onClick={toggleTheme}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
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
            onQuizSection={(bookId, bookTitle, node) => {
              stopAllAppAudio();
              setActiveChapter({ bookId, bookTitle, node, startInQuiz: true });
            }}
            onGoBooks={() => switchTab('books')}
          />
        )}
        {tab === 'return' && <ReturnStory />}
        {tab === 'books' && (
          <BooksShelf onBookChosen={() => switchTab('reader')} />
        )}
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

      {/* Friendly Stat Explanation Modal */}
      {info ? (
        <div
          className="kbj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={info.title}
          onClick={() => setStatModal(null)}
        >
          <div className="kbj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '36px' }}>{info.emoji}</span>
              <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>{info.title}</h2>
            </div>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase' }}>
                What it means
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '15px', lineHeight: 1.5 }}>{info.meaning}</p>
            </div>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase' }}>
                Why it matters
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '15px', lineHeight: 1.5 }}>{info.importance}</p>
            </div>
            <div className="kbj-card" style={{ padding: '12px 14px', borderColor: 'var(--kb-accent-primary)' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-accent-primary)', textTransform: 'uppercase' }}>
                What to do next
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '15px', lineHeight: 1.45 }}>{info.action}</p>
            </div>
            <button type="button" className="kbj-btn" onClick={() => setStatModal(null)}>
              Got it!
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
