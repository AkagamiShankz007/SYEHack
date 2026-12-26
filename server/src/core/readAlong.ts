import type { BookLine } from '../../../packages/contracts/index.ts';
import { lineStore } from './lineStore.ts';
import { sessionManager } from './session.ts';
import { BULBUL_DEFAULT_SPEAKERS, synthesizeSpeech } from '../sarvam/tts.ts';

export interface WordTimingFrame {
  word: string;
  t0: number;
  t1: number;
}

export interface PrefetchedLineAudio {
  cacheKey: string;
  lineId: string;
  lang: string;
  speaker: string;
  source: 'bulbul-v4' | 'estimated-no-key';
  audioBase64: string | null;
  words: WordTimingFrame[];
  cachedAt: string;
}

export interface ReadAlongState {
  sessionId: string;
  bookId: string;
  lang: string;
  speaker: string;
  lineIndex: number;
  status: 'idle' | 'playing' | 'paused' | 'ended';
  prefetchedCount: number;
}

const PREFETCH_AHEAD = 2;
const MAX_CACHE_ENTRIES = 120;
const audioCache = new Map<string, PrefetchedLineAudio>();
const states = new Map<string, ReadAlongState>();

export function buildCacheKey(lineId: string, lang: string, speaker: string): string {
  return `${lineId}:${lang.toLowerCase()}:${speaker.toLowerCase()}`;
}

/** Deterministic word timings fallback when SARVAM_API_KEY is unset (clearly labelled). */
export function buildEstimatedWordTimings(text: string, wordsPerMin = 155): WordTimingFrame[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const msPerWord = Math.round(60000 / wordsPerMin);
  let cursor = 0;
  return words.map((word) => {
    const duration = Math.max(140, Math.round(msPerWord * Math.min(1.6, Math.max(0.6, word.length / 5))));
    const frame = { word, t0: cursor, t1: cursor + duration };
    cursor += duration + 35;
    return frame;
  });
}

function cacheSet(key: string, value: PrefetchedLineAudio): void {
  if (audioCache.has(key)) {
    audioCache.delete(key);
  }
  audioCache.set(key, value);
  if (audioCache.size > MAX_CACHE_ENTRIES) {
    const oldest = audioCache.keys().next().value;
    if (oldest) audioCache.delete(oldest);
  }
}

export function getCachedLineAudio(
  lineId: string,
  lang: string,
  speaker: string,
): PrefetchedLineAudio | undefined {
  return audioCache.get(buildCacheKey(lineId, lang, speaker));
}

export async function prefetchLine(
  line: BookLine,
  lang: string,
  speaker?: string,
): Promise<{ entry: PrefetchedLineAudio; cacheHit: boolean }> {
  const resolvedSpeaker = speaker ?? BULBUL_DEFAULT_SPEAKERS[lang.toLowerCase()] ?? 'ananya';
  const key = buildCacheKey(line.id, lang, resolvedSpeaker);
  const existing = audioCache.get(key);
  if (existing) {
    return { entry: existing, cacheHit: true };
  }

  const words = buildEstimatedWordTimings(line.text);
  let audioBase64: string | null = null;
  let source: PrefetchedLineAudio['source'] = 'estimated-no-key';

  if (process.env.SARVAM_API_KEY) {
    const buffer = await synthesizeSpeech(line.text, lang, { speaker: resolvedSpeaker });
    audioBase64 = buffer.toString('base64');
    source = 'bulbul-v4';
  }

  const entry: PrefetchedLineAudio = {
    cacheKey: key,
    lineId: line.id,
    lang,
    speaker: resolvedSpeaker,
    source,
    audioBase64,
    words,
    cachedAt: new Date().toISOString(),
  };
  cacheSet(key, entry);
  return { entry, cacheHit: false };
}

/**
 * F9 — Multi-voice read-along step:
 * Prefetches current line + next PREFETCH_AHEAD lines, emits raw `word_timings`,
 * `audio`, and `line_state` SessionEvent frames to sessionManager.
 */
export async function playReadAlongLine(input: {
  sessionId: string;
  bookId: string;
  lineIndex: number;
  lang?: string;
  speaker?: string;
}): Promise<{
  state: ReadAlongState;
  current: PrefetchedLineAudio;
  cacheHit: boolean;
  prefetchedLineIds: string[];
}> {
  const lines = lineStore.getLines(input.bookId);
  if (lines.length === 0) {
    throw new Error(`No lines stored for bookId: ${input.bookId}`);
  }
  const safeIndex = Math.max(0, Math.min(lines.length - 1, input.lineIndex));
  const lang = input.lang ?? 'en';
  const speaker = input.speaker ?? BULBUL_DEFAULT_SPEAKERS[lang.toLowerCase()] ?? 'ananya';

  const currentLine = lines[safeIndex];
  const { entry: current, cacheHit } = await prefetchLine(currentLine, lang, speaker);

  const prefetchedLineIds: string[] = [];
  for (let offset = 1; offset <= PREFETCH_AHEAD; offset += 1) {
    const nextLine = lines[safeIndex + offset];
    if (!nextLine) break;
    await prefetchLine(nextLine, lang, speaker);
    prefetchedLineIds.push(nextLine.id);
  }

  const state: ReadAlongState = {
    sessionId: input.sessionId,
    bookId: input.bookId,
    lang,
    speaker,
    lineIndex: safeIndex,
    status: safeIndex >= lines.length - 1 ? 'ended' : 'playing',
    prefetchedCount: prefetchedLineIds.length,
  };
  states.set(input.sessionId, state);

  sessionManager.emit(input.sessionId, 'line_state', {
    lineId: currentLine.id,
    state: 'read',
    lineIndex: safeIndex,
  });
  sessionManager.emit(input.sessionId, 'audio', {
    lineId: currentLine.id,
    lang,
    speaker,
    source: current.source,
    hasAudio: Boolean(current.audioBase64),
    cacheHit,
  });
  sessionManager.emit(input.sessionId, 'word_timings', {
    lineId: currentLine.id,
    lineIndex: safeIndex,
    source: current.source,
    words: current.words,
  });

  return { state, current, cacheHit, prefetchedLineIds };
}

export function setReadAlongPaused(sessionId: string, paused: boolean): ReadAlongState | null {
  const state = states.get(sessionId);
  if (!state) return null;
  state.status = paused ? 'paused' : 'playing';
  sessionManager.emit(sessionId, 'audio', {
    status: state.status,
    lineIndex: state.lineIndex,
  });
  return { ...state };
}

export function getReadAlongState(sessionId: string): ReadAlongState | undefined {
  return states.get(sessionId);
}

export function clearReadAlongCache(): void {
  audioCache.clear();
  states.clear();
}
