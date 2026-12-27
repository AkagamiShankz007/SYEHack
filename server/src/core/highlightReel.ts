import type { SessionEvent } from '../../../packages/contracts/index.ts';

export interface ReelBeat {
  index: number;
  eventType: SessionEvent['t'];
  caption: string;
  startMs: number;
  durationMs: number;
}

export interface HighlightReel {
  totalDurationMs: number;
  maxDurationMs: 20000;
  beats: ReelBeat[];
  postCopy: string;
}

function describeEvent(ev: SessionEvent): string {
  switch (ev.t) {
    case 'ingest':
      return `Opened book (${String(ev.payload.lineCount ?? 0)} lines)`;
    case 'ink':
      return `Line returned in printed ink (p=${String(ev.payload.prob ?? 'n/a')})`;
    case 'hint':
      return `Stall detected → Socratic ${String(ev.payload.kind ?? 'hint')} nudge`;
    case 'line_state':
      return `Line state → ${String(ev.payload.state ?? 'updated')}`;
    case 'word_timings':
      return 'Read-along word timing sync';
    case 'audio':
      return 'Bulbul v4 audio playback';
  }
}

/**
 * F49: Generates a 20-second (20,000 ms) auto-highlight reel storyboard from SessionEvents.
 */
export function buildHighlightReel(
  events: SessionEvent[],
  bookId: string,
  honestAccuracyPct: number,
): HighlightReel {
  const MAX_DURATION_MS = 20000 as const;
  const selected = events.slice(0, 8);
  if (selected.length === 0) {
    return {
      totalDurationMs: 0,
      maxDurationMs: MAX_DURATION_MS,
      beats: [],
      postCopy: `Kitaab Band build-in-progress: no session events recorded yet for ${bookId}.`,
    };
  }

  const perBeatMs = Math.floor(MAX_DURATION_MS / selected.length);
  const beats: ReelBeat[] = selected.map((ev, index) => ({
    index: index + 1,
    eventType: ev.t,
    caption: describeEvent(ev),
    startMs: index * perBeatMs,
    durationMs: perBeatMs,
  }));

  const totalDurationMs = beats.reduce((sum, b) => sum + b.durationMs, 0);
  const postCopy = `Kitaab Band (build-in-progress): ${bookId} — ${beats.length} session highlights, ${honestAccuracyPct}% measured recall accuracy.`;

  return {
    totalDurationMs,
    maxDurationMs: MAX_DURATION_MS,
    beats,
    postCopy,
  };
}
