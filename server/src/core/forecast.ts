import { createHash } from 'node:crypto';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * S3, Word-level forgetting forecast (FSRS-4.5) & S4 calibration (Semantic P8).
 * FSRS arithmetic is pure and deterministic.
 * Key terms (numbers and proper names) come from Sarvam 105B (never a stopword/cardinal/unit list).
 */

export type TokenClass = 'number' | 'name' | 'other';
export type VerdictKind = 'kept' | 'partly' | 'missed' | 'locked';

export interface ExtractedTerm {
  text: string;
  kind: 'number' | 'name';
  unit?: string;
}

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
  keyTerms?: ExtractedTerm[];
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
  status: 'ok' | 'terms-unavailable';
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
const termsCache = new Map<string, ExtractedTerm[]>();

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

function lineCacheKey(lineId: string, text: string): string {
  return createHash('sha256').update(`${lineId}\n${text}`).digest('hex');
}

async function extractKeyTermsBatch(
  items: ForecastLineInput[],
): Promise<{ ok: true; map: Map<string, ExtractedTerm[]> } | { ok: false }> {
  const map = new Map<string, ExtractedTerm[]>();
  const missing: ForecastLineInput[] = [];

  for (const item of items) {
    if (item.keyTerms) {
      map.set(item.lineId, item.keyTerms);
      continue;
    }
    const key = lineCacheKey(item.lineId, item.text);
    const cached = termsCache.get(key);
    if (cached) {
      map.set(item.lineId, cached);
    } else {
      missing.push(item);
    }
  }

  if (missing.length === 0) return { ok: true, map };

  const provider = getSemanticProvider();
  for (let start = 0; start < missing.length; start += 10) {
    const batch = missing.slice(start, start + 10);
    const judgeRes = await provider.judge<Array<{ lineId: string; terms: ExtractedTerm[] }>>('forecast-terms', {
      system:
        'For each line, extract at most 6 concrete key terms that are easiest to forget: exact numbers/dates (kind:"number") and proper names/places (kind:"name"). ' +
        'Every term text MUST be an exact verbatim substring of that line. ' +
        'Return JSON: { "lines": [ { "lineId": "...", "terms": [ { "text": "...", "kind": "number"|"name" } ] } ] }.',
      user: JSON.stringify(batch.map((b) => ({ lineId: b.lineId, text: b.text }))),
      validate: (parsed) => {
        if (!parsed || typeof parsed !== 'object') return null;
        const arr = (parsed as { lines?: unknown }).lines;
        if (!Array.isArray(arr)) return null;
        const byId = new Map(batch.map((b) => [b.lineId, b.text]));
        const out: Array<{ lineId: string; terms: ExtractedTerm[] }> = [];
        for (const entry of arr) {
          if (!entry || typeof entry !== 'object') continue;
          const id = (entry as { lineId?: unknown }).lineId;
          const rawTerms = (entry as { terms?: unknown }).terms;
          if (typeof id !== 'string' || !byId.has(id) || !Array.isArray(rawTerms)) continue;
          const source = byId.get(id)!;
          const valid: ExtractedTerm[] = [];
          for (const t of rawTerms) {
            if (!t || typeof t !== 'object') continue;
            const text = (t as { text?: unknown }).text;
            const kind = (t as { kind?: unknown }).kind;
            if (typeof text !== 'string' || (kind !== 'number' && kind !== 'name')) continue;
            const clean = text.trim();
            if (!clean || !source.includes(clean)) continue;
            valid.push({ text: clean, kind });
            if (valid.length >= 6) break;
          }
          out.push({ lineId: id, terms: valid });
        }
        return out;
      },
    });

    if (!judgeRes.ok) {
      return { ok: false };
    }

    for (const entry of judgeRes.value) {
      map.set(entry.lineId, entry.terms);
      const src = batch.find((b) => b.lineId === entry.lineId);
      if (src) termsCache.set(lineCacheKey(src.lineId, src.text), entry.terms);
    }
  }

  return { ok: true, map };
}

export async function computeForecast(inputs: ForecastLineInput[]): Promise<ForecastOutput> {
  const termsRes = await extractKeyTermsBatch(inputs);
  const termsAvailable = termsRes.ok;

  let nowLines = 0;
  let weekLinesRaw = 0;
  let monthLinesRaw = 0;
  const lineResults: ForecastLineResult[] = [];
  const allFading: Array<{ phrase: string; tokenClass: TokenClass; r7: number; lineIdx: number }> = [];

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

    const lineTerms = termsAvailable ? (termsRes.map.get(item.lineId) ?? []) : [];
    const tokens: ForecastToken[] = lineTerms.map((term) => {
      const st = tokenStability(s, term.kind);
      const tr7 = retrievability(7, st);
      const tr30 = retrievability(30, st);
      return {
        text: term.text,
        normalized: term.text.toLowerCase(),
        tokenClass: term.kind,
        stability: Math.round(st * 1000) / 1000,
        r7: Math.round(tr7 * 1000) / 1000,
        r30: Math.round(tr30 * 1000) / 1000,
        fading: item.verdict === 'kept' || item.verdict === 'partly' ? tr7 < 0.8 : false,
      };
    });

    const lineFading = tokens
      .filter((t) => t.fading && t.tokenClass !== 'other')
      .map((t) => ({ phrase: t.text, tokenClass: t.tokenClass, r7: t.r7 }));

    for (const f of lineFading) {
      allFading.push({ ...f, lineIdx });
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

  const sortRisk = (a: (typeof allFading)[number], b: (typeof allFading)[number]) =>
    a.r7 - b.r7 || a.lineIdx - b.lineIdx;
  const pickedNums = allFading.filter((f) => f.tokenClass === 'number').sort(sortRisk).slice(0, 2);
  const pickedNames = allFading.filter((f) => f.tokenClass === 'name').sort(sortRisk).slice(0, 2);
  const selectedPhrases = [...pickedNums, ...pickedNames].map((f) => f.phrase);

  const n = inputs.length;
  const weekLines = Math.floor(weekLinesRaw);
  const monthLines = Math.floor(monthLinesRaw);

  let sentence: string;
  if (!termsAvailable) {
    sentence = `Prediction: about ${weekLines} of ${n} lines in a week, and about ${monthLines} in a month.`;
  } else if (selectedPhrases.length > 0) {
    sentence = `In a week you will still have the story. These words go first: ${selectedPhrases.join(', ')}.`;
  } else {
    sentence = `Prediction: about ${weekLines} of ${n} lines in a week.`;
  }

  return {
    nowLines,
    weekLinesRaw: Math.round(weekLinesRaw * 1000) / 1000,
    weekLines,
    monthLinesRaw: Math.round(monthLinesRaw * 1000) / 1000,
    monthLines,
    totalLines: n,
    fadingPhrases: selectedPhrases,
    sentence,
    lines: lineResults,
    status: termsAvailable ? 'ok' : 'terms-unavailable',
  };
}
