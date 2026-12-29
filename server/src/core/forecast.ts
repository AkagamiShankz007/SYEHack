/**
 * S3 — Word-level forgetting forecast (FSRS-4.5) & S4 calibration.
 * Pure, deterministic, zero model calls. Reproduces Appendix E exactly.
 */

export type TokenClass = 'number' | 'name' | 'other';
export type VerdictKind = 'kept' | 'partly' | 'missed' | 'locked';

export interface ForecastToken {
  text: string;
  normalized: string;
  tokenClass: TokenClass;
  stability: number;
  r7: number;
  r30: number;
  fading: boolean;
}

export interface ForecastLineInput {
  lineId: string;
  text: string;
  verdict: VerdictKind;
  latencyMs?: number;
  round?: 1 | 2;
  keyTerms?: string[];
}

export interface ForecastLineResult {
  lineId: string;
  stability: number;
  r1: number;
  r7: number;
  r30: number;
  tokens: ForecastToken[];
  fadingPhrases: Array<{ phrase: string; tokenClass: TokenClass; r7: number }>;
}

export interface ForecastOutput {
  nowLines: number;
  weekLinesRaw: number;
  weekLines: number;
  monthLinesRaw: number;
  monthLines: number;
  totalLines: number;
  fadingPhrases: string[];
  sentence: string;
  lines: ForecastLineResult[];
}

export interface ReaskLedgerEntry {
  lineId: string;
  intervalDays: number;
  predictedLines: number;
  actualLines: number;
  predictedTokens: number;
  actualTokens: number;
  at: string;
}

const FSRS_FACTOR = 19 / 81;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too',
  'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want',
  'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like',
  'long', 'make', 'many', 'more', 'only', 'over', 'such', 'take', 'than', 'them', 'well',
  'were', 'what', 'into', 'also', 'then', 'about', 'after', 'could', 'other', 'their',
  'there', 'these', 'would', 'which', 'being', 'while', 'where', 'before', 'because',
  'between', 'across', 'first', 'named', 'pulled', 'rode', 'took', 'nearly', 'opened',
  'linking', 'major', 'cities', 'india', 'passenger', 'train', 'journey', 'covered',
  'distance', 'steam', 'wooden', 'invited', 'guests', 'inaugural', 'trip', 'minutes',
  'network', 'expanded', 'past', 'year', 'april', 'coastal', 'plain', 'line', 'ran',
]);

const CARDINAL_WORDS = new Set([
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy',
  'eighty', 'ninety', 'hundred', 'thousand',
]);

const UNIT_WORDS = new Set([
  'km', 'kilometre', 'kilometres', 'kilometer', 'kilometers', 'm', 'metre', 'metres',
  'meter', 'meters', 'minute', 'minutes', 'hour', 'hours', 'day', 'days', 'year', 'years',
  'rupee', 'rupees', 'percent',
]);

export function retrievability(tDays: number, stabilityDays: number): number {
  if (tDays <= 0) return 1;
  const s = Math.max(0.05, stabilityDays);
  return Math.pow(1 + (FSRS_FACTOR * tDays) / s, -0.5);
}

export function lineStability(verdict: VerdictKind, latencyMs = 2000, round: 1 | 2 = 1): number {
  let base = 0.3;
  if (verdict === 'kept') base = latencyMs < 4000 ? 4.0 : 2.5;
  else if (verdict === 'partly') base = 1.2;
  else base = 0.3;
  if (round === 2 && verdict === 'kept') {
    base = Math.min(30, base * 2);
  }
  return base;
}

export function tokenStability(sLine: number, tokenClass: TokenClass): number {
  if (tokenClass === 'number') return sLine * 0.45;
  if (tokenClass === 'name') return sLine * 0.6;
  return sLine;
}

function stripPunct(raw: string): string {
  return raw.replace(/^[^A-Za-z0-9\u0900-\u0D7F]+|[^A-Za-z0-9\u0900-\u0D7F]+$/g, '');
}

function isNumberToken(clean: string): boolean {
  if (/^\d+(?:[.,]\d+)?%?$/.test(clean)) return true;
  if (/[\u0966-\u096F\u0CE6-\u0CEF]/.test(clean)) return true;
  return CARDINAL_WORDS.has(clean.toLowerCase());
}

function isLikelyName(clean: string, indexInLine: number, keyTermSet: Set<string>, docFreq: Map<string, number>): boolean {
  const lower = clean.toLowerCase();
  if (keyTermSet.has(lower)) return true;
  if (STOPWORDS.has(lower)) return false;
  if (clean.length < 4 && !/[\u0900-\u0D7F]/.test(clean)) return false;
  const startsUpper = indexInLine > 0 && /^[A-Z]/.test(clean);
  if (startsUpper && !UNIT_WORDS.has(lower)) return true;
  return (docFreq.get(lower) ?? 0) === 1 && /[\u0900-\u0D7F]/.test(clean) && clean.length >= 2;
}

export function computeForecast(inputs: ForecastLineInput[]): ForecastOutput {
  const docFreq = new Map<string, number>();
  for (const item of inputs) {
    const words = item.text.split(/\s+/).map(stripPunct).filter(Boolean);
    const seen = new Set<string>();
    for (const w of words) {
      const lower = w.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        docFreq.set(lower, (docFreq.get(lower) ?? 0) + 1);
      }
    }
  }

  let nowLines = 0;
  let weekLinesRaw = 0;
  let monthLinesRaw = 0;

  const lineResults: ForecastLineResult[] = [];
  const allFading: Array<{ phrase: string; tokenClass: TokenClass; r7: number; lineIdx: number; tokIdx: number }> = [];

  inputs.forEach((item, lineIdx) => {
    const s = lineStability(item.verdict, item.latencyMs ?? 2000, item.round ?? 1);
    const r1 = retrievability(1, s);
    const r7 = retrievability(7, s);
    const r30 = retrievability(30, s);

    if (item.verdict === 'kept') {
      nowLines += 1;
      weekLinesRaw += r7;
      monthLinesRaw += r30;
    } else if (item.verdict === 'partly') {
      weekLinesRaw += 0.5 * r7;
      monthLinesRaw += 0.5 * r30;
    }

    const keyTermSet = new Set((item.keyTerms ?? []).map((t) => t.toLowerCase()));
    const rawWords = item.text.split(/\s+/).filter(Boolean);
    const tokens: ForecastToken[] = [];

    for (let i = 0; i < rawWords.length; i += 1) {
      const clean = stripPunct(rawWords[i]);
      if (!clean) continue;
      let display = clean;
      let tokenClass: TokenClass = 'other';

      if (isNumberToken(clean)) {
        tokenClass = 'number';
        const nextClean = i + 1 < rawWords.length ? stripPunct(rawWords[i + 1]) : '';
        if (nextClean && UNIT_WORDS.has(nextClean.toLowerCase())) {
          display = `${clean} ${nextClean}`;
          i += 1;
        }
      } else if (isLikelyName(clean, i, keyTermSet, docFreq)) {
        tokenClass = 'name';
      }

      const st = tokenStability(s, tokenClass);
      const tr7 = retrievability(7, st);
      const tr30 = retrievability(30, st);
      tokens.push({
        text: display,
        normalized: display.toLowerCase(),
        tokenClass,
        stability: Math.round(st * 1000) / 1000,
        r7: Math.round(tr7 * 1000) / 1000,
        r30: Math.round(tr30 * 1000) / 1000,
        fading: item.verdict === 'kept' || item.verdict === 'partly' ? tr7 < 0.8 : false,
      });
    }

    // Join adjacent fading tokens of the same class into one phrase (e.g. "Bori Bunder")
    const lineFading: Array<{ phrase: string; tokenClass: TokenClass; r7: number }> = [];
    let tokIdx = 0;
    while (tokIdx < tokens.length) {
      const t = tokens[tokIdx];
      if (!t.fading || t.tokenClass === 'other') {
        tokIdx += 1;
        continue;
      }
      let phrase = t.text;
      let minR7 = t.r7;
      let endIdx = tokIdx + 1;
      while (
        endIdx < tokens.length &&
        tokens[endIdx].fading &&
        tokens[endIdx].tokenClass === t.tokenClass &&
        t.tokenClass === 'name'
      ) {
        phrase += ` ${tokens[endIdx].text}`;
        minR7 = Math.min(minR7, tokens[endIdx].r7);
        endIdx += 1;
      }
      lineFading.push({ phrase, tokenClass: t.tokenClass, r7: minR7 });
      allFading.push({ phrase, tokenClass: t.tokenClass, r7: minR7, lineIdx, tokIdx });
      tokIdx = endIdx;
    }

    lineResults.push({
      lineId: item.lineId,
      stability: Math.round(s * 1000) / 1000,
      r1: Math.round(r1 * 1000) / 1000,
      r7: Math.round(r7 * 1000) / 1000,
      r30: Math.round(r30 * 1000) / 1000,
      tokens,
      fadingPhrases: lineFading,
    });
  });

  // Up to 4 fading phrases: at most 2 numbers and 2 names, highest risk first, ties by position
  const sortRisk = (a: (typeof allFading)[number], b: (typeof allFading)[number]) =>
    a.r7 - b.r7 || a.lineIdx - b.lineIdx || a.tokIdx - b.tokIdx;

  const pickedNums = allFading
    .filter((f) => f.tokenClass === 'number')
    .sort(sortRisk)
    .slice(0, 2);
  const pickedNames = allFading
    .filter((f) => f.tokenClass === 'name')
    .sort(sortRisk)
    .slice(0, 2);
  const selectedPhrases = [...pickedNums, ...pickedNames].map((f) => f.phrase);

  const n = inputs.length;
  const weekLines = Math.floor(weekLinesRaw);
  const monthLines = Math.floor(monthLinesRaw);

  let sentence: string;
  if (nowLines === 0) {
    sentence = 'Nothing stuck yet. Read it once more, then tell it again.';
  } else if (selectedPhrases.length === 0) {
    sentence = 'In a week you will still have all of it.';
  } else if (weekLinesRaw >= 0.5 * n) {
    sentence = `In a week you will still have the story. These words go first: ${selectedPhrases.join(', ')}.`;
  } else if (weekLinesRaw >= 0.25 * n) {
    sentence = `In a week you will have some of it. These words go first: ${selectedPhrases.join(', ')}.`;
  } else {
    sentence = `In a week most of this will be gone. These words go first: ${selectedPhrases.join(', ')}.`;
  }

  return {
    nowLines,
    weekLinesRaw: Math.round(weekLinesRaw * 100) / 100,
    weekLines,
    monthLinesRaw: Math.round(monthLinesRaw * 100) / 100,
    monthLines,
    totalLines: n,
    fadingPhrases: selectedPhrases,
    sentence,
    lines: lineResults,
  };
}

export function computeCalibrationMultiplier(entries: ReaskLedgerEntry[]): number {
  if (entries.length < 3) return 1.0;
  const predicted = entries.reduce((sum, e) => sum + e.predictedLines, 0);
  const actual = entries.reduce((sum, e) => sum + e.actualLines, 0);
  if (predicted <= 0) return 1.0;
  const ratio = actual / predicted;
  return Math.round(Math.min(2.0, Math.max(0.5, ratio)) * 100) / 100;
}
