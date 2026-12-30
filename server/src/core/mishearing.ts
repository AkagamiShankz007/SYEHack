import { cosine } from '../sarvam/embeddings.ts';
import { SEMANTIC_CONFIG } from './semanticConfig.ts';
import { getSemanticProvider } from './semanticProvider.ts';

/**
 * Semantic mishearing triage (v3 §5.3.2 / Semantic P6).
 * Generates candidates using consonant skeleton + Levenshtein distance (candidate generation only).
 * Confirms a chip ONLY if swapping the heard token for the line token raises embedding similarity
 * by at least SEMANTIC_CONFIG.mishearingMinGain. Never mutates verdicts automatically.
 */

export interface MishearingCandidate {
  lineId: string;
  heard: string;
  token: string;
  distance: number;
  simGain?: number;
}

function stripIndicMarks(word: string): string {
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

export async function findMishearingCandidates(
  lines: Array<{ id: string; text: string }>,
  transcript: string,
  targetLineIds?: Set<string>,
): Promise<MishearingCandidate[]> {
  const transcriptTokens = [...new Set(tokenize(transcript))];
  const transcriptLowerSet = new Set(transcriptTokens.map((w) => w.toLowerCase()));
  const rawProposals: Array<{ lineId: string; lineText: string; heard: string; token: string; distance: number; swapped: string }> = [];

  for (const line of lines) {
    if (targetLineIds && !targetLineIds.has(line.id)) continue;

    for (const token of tokenize(line.text)) {
      const lower = token.toLowerCase();
      if (transcriptLowerSet.has(lower)) continue;

      const indic = isIndic(token);
      if (!indic && token.length < 4) continue;
      if (indic && token.length < 3) continue;

      const normToken = skeleton(token);
      const maxDist = 2;

      for (const heard of transcriptTokens) {
        if (heard.toLowerCase() === lower) continue;
        const normHeard = skeleton(heard);
        if (Math.abs(normHeard.length - normToken.length) > maxDist) continue;
        const dist = levenshtein(normToken, normHeard);
        if (dist <= maxDist) {
          const escaped = heard.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const swapped = transcript.replace(new RegExp(`\\b${escaped}\\b`, 'i'), token);
          if (swapped !== transcript) {
            rawProposals.push({
              lineId: line.id,
              lineText: line.text,
              heard,
              token,
              distance: dist,
              swapped,
            });
          }
        }
      }
    }
  }

  if (rawProposals.length === 0) return [];

  // Confirm candidates semantically: no embeddings means no chips.
  const provider = getSemanticProvider();
  const uniqueLineTexts = [...new Set(rawProposals.map((p) => p.lineText))];
  const [lineRes, origRes, swapRes] = await Promise.all([
    provider.embed(uniqueLineTexts, 'document'),
    provider.embed([transcript], 'query'),
    provider.embed(rawProposals.map((p) => p.swapped), 'query'),
  ]);

  if (!lineRes.ok || !origRes.ok || !swapRes.ok || origRes.vectors.length === 0) {
    return [];
  }

  const lineVecMap = new Map<string, number[]>();
  uniqueLineTexts.forEach((t, idx) => lineVecMap.set(t, lineRes.vectors[idx] ?? []));
  const origVec = origRes.vectors[0];

  const bestByLine = new Map<string, MishearingCandidate>();
  rawProposals.forEach((p, idx) => {
    const lVec = lineVecMap.get(p.lineText);
    const sVec = swapRes.vectors[idx];
    if (!lVec || !sVec) return;
    const origSim = cosine(origVec, lVec);
    const swapSim = cosine(sVec, lVec);
    const gain = swapSim - origSim;
    if (gain < SEMANTIC_CONFIG.mishearingMinGain) return;
    const prev = bestByLine.get(p.lineId);
    if (!prev || gain > (prev.simGain ?? 0)) {
      bestByLine.set(p.lineId, {
        lineId: p.lineId,
        heard: p.heard,
        token: p.token,
        distance: p.distance,
        simGain: Math.round(gain * 1000) / 1000,
      });
    }
  });

  return [...bestByLine.values()];
}
