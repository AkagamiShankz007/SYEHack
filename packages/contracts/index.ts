export type LineState = 'unread' | 'read' | 'blank' | 'spoken'
  | 'inked' | 'amber'; // amber = reader overruled the model

export interface BookLine {
  id: string; // stable: sha256(bookId + ordinal + text)
  ordinal: number;
  chapter: string;
  text: string;
  lang: 'en'|'hi'|'kn'|'ta'|'te'|'bn'|'mr';
}

export interface MarkRequest {
  bookId: string;
  lineIds: string[]; // <= 50 per call
  answer: string; // what the reader SAID (transcript)
  timing?: { startMs: number; endMs: number };
  hesit?: number; // 0..1 acoustic hesitation feature
}

export interface MarkResult {
  lineId: string;
  prob: number; // probability ONLY — 0..1
  label: 'ink' | 'amber' | 'null'; // null = no claim
  evidence?: string; // exact quoted sentence from the book
  state: LineState;
  latencyMs: number;
  mode?: 'prism' | 'deterministic-fallback'; // additive: true scorer provenance
}

export interface HintRequest {
  lineId: string;
  bookId: string;
  text: string; // ONLY the stalled sentence + book id
  stallMs: number; // >= 5000 to trigger
  sessionId: string;
}

export interface HintResult {
  kind: 'whisper' | 'image' | 'none';
  payload: { text?: string; imageUrl?: string; attribution?: string;
    caption?: string };
  source: 'found' | 'generated' | 'whisper';
  auxiliaryModel: string; // REQUIRED label — auxiliary, not Sarvam core
  cached: boolean;
  budgetUsedMs: number;
}

export interface HabitState {
  streakDays: number;
  xp: number;
  level: number;
  hearts: number;
  lastReadAt: string | null; // ISO
  dueLines: number; // FSRS-due count for today
  episode?: { chapter: number; cliffhangerAt: number | null;
    resumeAt: string | null };
}

export interface SessionEvent { // pushed over WS — every screen owner consumes
  t: 'ingest' | 'line_state' | 'word_timings' | 'audio' | 'ink' | 'hint';
  ts: number;
  payload: Record<string, unknown>;
}
