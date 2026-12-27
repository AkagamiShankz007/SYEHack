import { useEffect, useState } from 'react';
import { FIXTURE_BOOK_ID, FIXTURE_HABIT_STATE, FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState } from '../components/kit/index.tsx';
import { apiFetch } from '../lib/api.ts';

interface EpisodeChapter {
  chapterNumber: number;
  title: string;
  lineCount: number;
  startOrdinal: number;
  endOrdinal: number;
}

interface EpisodeResponse {
  plan: {
    bookId: string;
    chaptersPerDay: number;
    currentChapter: number;
    cliffhangerAt: number;
    resumeAt: string;
    resumeLabel: string;
    tomorrowTeaser: string;
    chapters: EpisodeChapter[];
  };
  recap: {
    bookId: string;
    upToOrdinal: number;
    script: string;
    source: string;
    audioStatus: string;
  };
}

interface MomentumResponse {
  projections: {
    bookId: string;
    dueLinesToday: number;
    projectedForgettingDate: string;
    retentionLabel: string;
  }[];
}

function buildFallbackEpisode(chaptersPerDay: number, chapter: number): EpisodeResponse {
  const ch1 = FIXTURE_LINES.filter((l) => l.ordinal <= 20);
  const ch2 = FIXTURE_LINES.filter((l) => l.ordinal > 20);
  const cliffhangerAt = chapter === 1 ? 20 : 40;
  return {
    plan: {
      bookId: FIXTURE_BOOK_ID,
      chaptersPerDay,
      currentChapter: chapter,
      cliffhangerAt,
      resumeAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
      resumeLabel: 'Come back in 6 h',
      tomorrowTeaser:
        chapter === 1
          ? `Next in Chapter 2: "${ch2[0]?.text.slice(0, 72) ?? ''}..."`
          : 'Final chapter reached — ready for full-book recall.',
      chapters: [
        { chapterNumber: 1, title: ch1[0]?.chapter ?? 'Chapter 1', lineCount: ch1.length, startOrdinal: 1, endOrdinal: 20 },
        { chapterNumber: 2, title: ch2[0]?.chapter ?? 'Chapter 2', lineCount: ch2.length, startOrdinal: 21, endOrdinal: 40 },
      ],
    },
    recap: {
      bookId: FIXTURE_BOOK_ID,
      upToOrdinal: cliffhangerAt,
      script: `Previously: ${FIXTURE_LINES[0]?.text ?? ''} Where you stopped: ${FIXTURE_LINES[cliffhangerAt - 1]?.text ?? ''}`,
      source: 'extractive-fallback',
      audioStatus: 'text-fallback',
    },
  };
}

export function Episodes({ onGoToReturn }: { onGoToReturn?: () => void }) {
  const [chaptersPerDay, setChaptersPerDay] = useState(1);
  const [currentChapter, setCurrentChapter] = useState(1);
  const [data, setData] = useState<EpisodeResponse | null>(null);
  const [momentum, setMomentum] = useState<MomentumResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');

  async function loadEpisode(pace: number, chapter: number) {
    setStatus('loading');
    try {
      const [ep, mom] = await Promise.all([
        apiFetch<EpisodeResponse>(`/api/episodes/${encodeURIComponent(FIXTURE_BOOK_ID)}?chaptersPerDay=${pace}&chapter=${chapter}`),
        apiFetch<MomentumResponse>(`/api/momentum?bookId=${encodeURIComponent(FIXTURE_BOOK_ID)}`),
      ]);
      setData(ep);
      setMomentum(mom);
      setStatus('ready');
    } catch {
      setData(buildFallbackEpisode(pace, chapter));
      setMomentum({
        projections: [
          {
            bookId: FIXTURE_BOOK_ID,
            dueLinesToday: FIXTURE_HABIT_STATE.dueLines,
            projectedForgettingDate: new Date(Date.now() + 86400000).toISOString(),
            retentionLabel: `${FIXTURE_HABIT_STATE.dueLines} lines due tomorrow`,
          },
        ],
      });
      setStatus('fallback');
    }
  }

  useEffect(() => {
    void loadEpisode(chaptersPerDay, currentChapter);
  }, [chaptersPerDay, currentChapter]);

  if (status === 'loading' || !data) {
    return <HonestState status="loading" message="Loading episode strip and spoiler-safe recap..." />;
  }

  const projection = momentum?.projections[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      {status === 'fallback' ? (
        <HonestState
          status="offline"
          message="Using Day 2 fixture episode & recap (backend offline)."
          onRetry={() => void loadEpisode(chaptersPerDay, currentChapter)}
        />
      ) : null}

      <Card title={`Series: ${data.plan.bookId}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span className="kb-badge">Episode {data.plan.currentChapter} of {data.plan.chapters.length}</span>
          <label style={{ fontSize: 'var(--kb-text-sm)' }}>
            Pace:{' '}
            <select
              aria-label="Chapters per day"
              value={chaptersPerDay}
              onChange={(e) => setChaptersPerDay(Number(e.target.value))}
            >
              <option value={1}>1 chapter/day</option>
              <option value={2}>2 chapters/day</option>
              <option value={3}>3 chapters/day</option>
              <option value={5}>5 chapters/day</option>
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', gap: 'var(--kb-space-2)', marginTop: 'var(--kb-space-3)', flexWrap: 'wrap' }}>
          {data.plan.chapters.map((ch) => (
            <Button
              key={ch.chapterNumber}
              variant={ch.chapterNumber === currentChapter ? 'primary' : 'secondary'}
              onClick={() => setCurrentChapter(ch.chapterNumber)}
            >
              Ch {ch.chapterNumber} ({ch.lineCount} lines)
            </Button>
          ))}
        </div>
      </Card>

      <Card title="Previously On… (Spoiler-Safe Recap)">
        <p style={{ margin: 0, fontFamily: 'var(--kb-font-serif)' }}>{data.recap.script}</p>
        <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Capped at line {data.recap.upToOrdinal} · {data.recap.source} ({data.recap.audioStatus})
        </p>
      </Card>

      <Card title="Cliffhanger Cutoff & Timed Resume">
        <p style={{ margin: 0, fontSize: 'var(--kb-text-sm)' }}>
          <strong>Paused at line {data.plan.cliffhangerAt}.</strong> {data.plan.resumeLabel}.
        </p>
        <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
          {data.plan.tomorrowTeaser}
        </p>
        {projection ? (
          <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
            Momentum: {projection.retentionLabel}
          </p>
        ) : null}
        {onGoToReturn ? (
          <div style={{ marginTop: 'var(--kb-space-3)' }}>
            <Button onClick={onGoToReturn}>Close Book &amp; Retell</Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
