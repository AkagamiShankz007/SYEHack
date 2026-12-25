import type {
  BookLine,
  HabitState,
  HintResult,
  MarkResult,
  SessionEvent,
} from '../contracts/index.ts';

export const FIXTURE_BOOK_ID = 'fixture-public-domain-01';

// Pure-JS SHA-256 (synchronous, works in both Node and browser Vite bundles).
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const W = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

function makeLineId(bookId: string, ordinal: number, text: string): string {
  return sha256Hex(`${bookId}${ordinal}${text}`);
}

const SAMPLE_SENTENCES: string[] = [
  'The morning train arrived at the small station before the mist had lifted from the river.',
  'An old bookseller unlocked his wooden stall and stacked the cloth-bound volumes by the lantern.',
  'Every traveler who paused there asked for a story short enough to finish before the next whistle.',
  'He kept a brass bell beside the ledger to remind readers when it was time to close the cover.',
  'A young clerk bought a slim volume on memory and promised to return it by Friday.',
  'On the first page, someone had written in pencil that forgetting begins the moment we stop speaking.',
  'The clerk read three paragraphs aloud while waiting for the kettle to boil on the platform.',
  'Steam curled across the ink, softening the sharp corners of the serif letters.',
  'When the whistle blew, he slipped the book into his coat pocket and stepped onto the carriage.',
  'Across from him sat a botanist sketching wild mustard leaves in a pocket notebook.',
  'She asked what he was reading, and he tried to retell the opening without looking down.',
  'Two details came back immediately: the brass bell and the mist over the river.',
  'A third detail slipped away until she asked what the bookseller had stacked by the lantern.',
  'Then he remembered the cloth-bound volumes and smiled at how clearly the scene returned.',
  'At the second stop, a schoolteacher boarded carrying a satchel of Kannada and Hindi primers.',
  'She explained that her students remembered verses best when they spoke them before checking the page.',
  'The botanist nodded and showed how she marked each plant specimen with the date of its first bloom.',
  'Without a date, she said, even a clear memory drifts into the wrong season.',
  'The clerk opened his notebook and wrote down three short questions for himself.',
  'First: why did the bookseller keep a brass bell beside his ledger?',
  'Second: what happened to a sentence the moment a reader stopped speaking it aloud?',
  'Third: how many details returned only after another person asked a quiet prompt?',
  'By noon the mist had cleared, revealing brick kilns and flooded paddy fields beside the track.',
  'The carriage grew warm, and several passengers dozed against the slatted wooden shutters.',
  'Instead of reading further, the clerk closed his eyes and recited the middle paragraph.',
  'He stumbled on a number—was it two stops or three before the river bridge?',
  'Opening the book for a single second, he checked the digit and underlined it lightly.',
  'Later he told the teacher that numbers were the first things to drift in his head.',
  'She laughed and said her students always turned seventeen into seventy unless they paused.',
  'That was why she asked them to tap the desk once before speaking any date or figure.',
  'At the junction, the clerk stepped down to buy roasted groundnuts wrapped in newspaper.',
  'Even the torn column of newsprint tempted him to read, close his eyes, and summarize it.',
  'He found that three sentences were enough to hold a whole scene steady for an afternoon.',
  'More than three hundred words at once felt heavy, like carrying water in an unbaked pot.',
  'Less than two hundred words felt too brief to leave a clear picture behind.',
  'Somewhere between two and three hundred words, a passage stayed whole in the mind.',
  'When the return train pulled in at dusk, the lantern at the bookstall was already lit.',
  'The old bookseller looked up from his ledger and asked what the clerk still remembered.',
  'Without opening the cover, the clerk told back the morning scene from river to junction.',
  'The bookseller rang the brass bell once and penciled tomorrow’s date inside the back flap.',
];

export const FIXTURE_LINES: BookLine[] = SAMPLE_SENTENCES.map((text, idx) => {
  const ordinal = idx + 1;
  const chapter = ordinal <= 20 ? 'Chapter 1: Morning Platform' : 'Chapter 2: The Return Train';
  return {
    id: makeLineId(FIXTURE_BOOK_ID, ordinal, text),
    ordinal,
    chapter,
    text,
    lang: 'en',
  };
});

export interface FixtureWordTiming {
  lineId: string;
  word: string;
  startMs: number;
  endMs: number;
}

export const FIXTURE_WORD_TIMINGS: FixtureWordTiming[] = FIXTURE_LINES.slice(0, 10).flatMap(
  (line, lineIdx) => {
    const words = line.text.split(/\s+/);
    const baseMs = lineIdx * 4000;
    return words.map((word, wIdx) => ({
      lineId: line.id,
      word,
      startMs: baseMs + wIdx * 240,
      endMs: baseMs + (wIdx + 1) * 240 - 20,
    }));
  },
);

export const FIXTURE_MARKS: MarkResult[] = FIXTURE_LINES.map((line, idx) => {
  if (idx % 5 === 0) {
    return {
      lineId: line.id,
      prob: 0.91,
      label: 'ink',
      evidence: line.text,
      state: 'inked',
      latencyMs: 420,
    };
  }
  if (idx % 5 === 1) {
    return {
      lineId: line.id,
      prob: 0.78,
      label: 'amber',
      evidence: line.text,
      state: 'amber',
      latencyMs: 510,
    };
  }
  return {
    lineId: line.id,
    prob: 0.42,
    label: 'null',
    state: 'blank',
    latencyMs: 390,
  };
});

export const FIXTURE_HINTS: HintResult[] = [
  {
    kind: 'whisper',
    payload: {
      text: 'Think about what sat beside the ledger.',
      caption: '6-word Socratic nudge',
    },
    source: 'whisper',
    auxiliaryModel: 'auxiliary-whisper-nudge-v1',
    cached: true,
    budgetUsedMs: 180,
  },
  {
    kind: 'image',
    payload: {
      imageUrl: '/fixtures/brass-bell.svg',
      attribution: 'Fixture pack public-domain illustration',
      caption: 'A small brass station bell',
    },
    source: 'found',
    auxiliaryModel: 'auxiliary-visual-cue-v1',
    cached: true,
    budgetUsedMs: 320,
  },
];

export const FIXTURE_HABIT_STATE: HabitState = {
  streakDays: 3,
  xp: 140,
  level: 2,
  hearts: 5,
  lastReadAt: '2026-12-25T08:30:00.000Z',
  dueLines: 6,
  episode: {
    chapter: 1,
    cliffhangerAt: 20,
    resumeAt: null,
  },
};

export const FIXTURE_SESSION_EVENTS: SessionEvent[] = [
  {
    t: 'ingest',
    ts: 1766651400000,
    payload: { bookId: FIXTURE_BOOK_ID, lineCount: FIXTURE_LINES.length },
  },
  {
    t: 'line_state',
    ts: 1766651401000,
    payload: { lineId: FIXTURE_LINES[0].id, state: 'inked' },
  },
  {
    t: 'ink',
    ts: 1766651402000,
    payload: { lineId: FIXTURE_LINES[0].id, prob: 0.91, label: 'ink' },
  },
  {
    t: 'hint',
    ts: 1766651407000,
    payload: { lineId: FIXTURE_LINES[2].id, kind: 'whisper', stallMs: 5200 },
  },
];
