import {
  buildChaptersFromActiveBook,
  type JourneyNode,
  type JourneyProgressState,
} from '../lib/journeyProgress.ts';
import { IconAward, IconBookOpen, IconLock, IconSparkles, IconSpeech, IconTarget } from '../components/Icons.tsx';

interface JourneyPathProps {
  progress: JourneyProgressState;
  onStartChapter: (bookId: string, bookTitle: string, node: JourneyNode) => void;
  onGoBooks: () => void;
}

const OFFSETS = [0, -48, 0, 48];
const NODE_ICONS: React.ReactNode[] = [
  <IconBookOpen size={24} />,
  '⭐',
  <IconSpeech size={24} />,
  <IconSparkles size={24} />,
  <IconTarget size={24} />,
  <IconAward size={24} />,
];

export function JourneyPath({ progress, onStartChapter, onGoBooks }: JourneyPathProps) {
  const { bookId, bookTitle, chapters } = buildChaptersFromActiveBook();
  const doneSet = new Set(progress.completedIds);

  const firstOpenIdx = chapters.findIndex((l) => !doneSet.has(l.id));
  const activeIdx = firstOpenIdx === -1 ? Math.max(0, chapters.length - 1) : firstOpenIdx;
  const doneCount = chapters.filter((l) => doneSet.has(l.id)).length;
  const pct = chapters.length > 0 ? Math.round((doneCount / chapters.length) * 100) : 0;

  return (
    <div className="kbj-screen" style={{ paddingBottom: '176px' }}>
      <div className="kbj-banner">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 800, opacity: 0.8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Now Reading
            </div>
            <div
              style={{
                fontFamily: 'var(--kb-font-serif)',
                fontSize: '21px',
                fontWeight: 700,
                marginTop: '2px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {bookTitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onGoBooks}
            style={{
              background: 'rgba(0,0,0,0.14)',
              border: 'none',
              borderRadius: '12px',
              padding: '8px 14px',
              color: 'inherit',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Change
          </button>
        </div>
        <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ flex: 1, height: '10px', borderRadius: '999px', background: 'rgba(0,0,0,0.18)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'currentColor', borderRadius: '999px', transition: 'width 350ms ease' }} />
          </div>
          <span style={{ fontSize: '13px', fontWeight: 800 }}>{doneCount}/{chapters.length}</span>
        </div>
      </div>

      <div className="kbj-path" aria-label="Reading journey">
        {chapters.map((node, idx) => {
          const isDone = doneSet.has(node.id);
          const isActive = idx === activeIdx && !isDone;
          const isUnlocked = isDone || idx <= activeIdx;
          const offset = OFFSETS[idx % OFFSETS.length];
          const emoji: React.ReactNode = isDone ? '✓' : isUnlocked ? NODE_ICONS[idx % NODE_ICONS.length] : <IconLock size={22} />;

          return (
            <div
              key={node.id}
              className="kbj-node-wrap"
              style={{ transform: `translateX(${offset}px)` }}
            >
              {isActive ? <div className="kbj-start-bubble">START</div> : null}
              <button
                type="button"
                className={`kbj-node ${
                  isDone ? 'kbj-node--done' : isActive ? 'kbj-node--active' : 'kbj-node--locked'
                }`}
                disabled={!isUnlocked}
                aria-label={`${node.title}: ${isDone ? 'Completed' : isActive ? 'Start reading' : 'Locked'}`}
                onClick={() => onStartChapter(bookId, bookTitle, node)}
              >
                {emoji}
              </button>
              <span className="kbj-node-label">{node.title}</span>
            </div>
          );
        })}
      </div>

      {chapters[activeIdx] ? (
        <div className="kbj-sticky-cta">
          <button
            type="button"
            className="kbj-btn"
            onClick={() => onStartChapter(bookId, bookTitle, chapters[activeIdx])}
          >
            {doneSet.has(chapters[activeIdx].id) ? 'Read & Quiz again' : `Start ${chapters[activeIdx].title}`} →
          </button>
        </div>
      ) : null}
    </div>
  );
}
