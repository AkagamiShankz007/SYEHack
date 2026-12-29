/**
 * Deterministic mishearing triage (v3 §5.3.2).
 * Never mutates verdicts automatically — produces candidate chips for the reader to confirm.
 */

export interface MishearingCandidate {
  lineId: string;
  heard: string;
  token: string;
  distance: number;
}

const COMMON_STOP = new Set([
  'about', 'above', 'after', 'again', 'along', 'always', 'among', 'around', 'before',
  'being', 'below', 'between', 'could', 'every', 'first', 'found', 'great', 'house',
  'large', 'later', 'little', 'might', 'never', 'other', 'place', 'right', 'shall',
  'should', 'since', 'small', 'still', 'story', 'their', 'there', 'these', 'thing',
  'think', 'those', 'three', 'through', 'under', 'until', 'where', 'which', 'while',
  'whose', 'would', 'years', 'young',
]);

function stripIndicMarks(word: string): string {
  // Strip Devanagari & Kannada vowel signs / nukta / halant for consonant-skeleton matching
  return word.replace(/[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962-\u0963\u0C80-\u0C83\u0CBC-\u0CCD\u0CD5-\u0CD6]/g, '');
}

function skeleton(word: string): string {
  if (isIndic(word)) return stripIndicMarks(word.toLowerCase());
  const lower = word.toLowerCase();
  if (lower.length < 7) return lower;
  return lower[0] + lower.slice(1).replace(/[aeiou]+/g, '');
}

function isIndic(word: string): boolean {
  return /[\u0900-\u0D7F]/.test(word);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function tokenize(text: string): string[] {
  return (text.match(/[A-Za-z\u0900-\u0D7F]{3,}/g) ?? [])
    .map((w) => w.trim())
    .filter(Boolean);
}

export function findMishearingCandidates(
  lines: Array<{ id: string; text: string }>,
  transcript: string,
  targetLineIds?: Set<string>,
): MishearingCandidate[] {
  const docFreq = new Map<string, number>();
  for (const line of lines) {
    const seenInLine = new Set(tokenize(line.text).map((w) => w.toLowerCase()));
    for (const w of seenInLine) {
      docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
    }
  }

  const transcriptTokens = [...new Set(tokenize(transcript))];
  const transcriptLowerSet = new Set(transcriptTokens.map((w) => w.toLowerCase()));
  const candidates: MishearingCandidate[] = [];

  for (const line of lines) {
    if (targetLineIds && !targetLineIds.has(line.id)) continue;

    for (const token of tokenize(line.text)) {
      const lower = token.toLowerCase();
      if (COMMON_STOP.has(lower)) continue;
      if ((docFreq.get(lower) ?? 0) > 1) continue;
      if (transcriptLowerSet.has(lower)) continue;

      const indic = isIndic(token);
      if (!indic && token.length < 5) continue;
      if (indic && token.length < 3) continue;

      const normToken = skeleton(token);
      const maxDist = indic
        ? (normToken.length >= 8 ? 2 : 1)
        : (normToken.length >= 7 ? 2 : 1);

      let best: { heard: string; distance: number } | null = null;
      for (const heard of transcriptTokens) {
        if (heard.toLowerCase() === lower) continue;
        const normHeard = skeleton(heard);
        if (Math.abs(normHeard.length - normToken.length) > maxDist) continue;
        const dist = levenshtein(normToken, normHeard);
        if (dist <= maxDist && (!best || dist < best.distance)) {
          best = { heard, distance: dist };
        }
      }

      if (best) {
        candidates.push({
          lineId: line.id,
          heard: best.heard,
          token,
          distance: best.distance,
        });
        break; // At most one chip per line
      }
    }
  }

  return candidates;
}
