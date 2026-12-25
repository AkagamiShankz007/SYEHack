import type { BookLine } from '../../../packages/contracts/index.ts';
import { extractEvidenceSentence, tokenizeContentWords } from '../core/evidence.ts';
import { normalizeProb, PRISM_THRESHOLDS } from '../core/thresholds.ts';
import { SARVAM_API_BASE } from './client.ts';

export type PrismMode = 'prism' | 'deterministic-fallback';

export interface PrismQuestion {
  lineId: string;
  type: 'null';
  prompt: string;
}

export interface PrismLineScore {
  lineId: string;
  prob: number;
  evidence?: string;
  mode: PrismMode;
}

/**
 * Build one calibrated evaluation question per open line (F2).
 * Always uses type: "null" so the scorer returns probabilities ONLY, never verdicts.
 */
export function buildPrismQuestion(line: BookLine): PrismQuestion {
  return {
    lineId: line.id,
    type: 'null',
    prompt: `Estimate probability [0..1] that the reader recalled this line: "${line.text}"`,
  };
}

/**
 * Deterministic local lexical-overlap scorer used when SARVAM_API_KEY is unset
 * or when the upstream Prism API is unreachable (graceful degradation rule).
 */
export function scoreLineDeterministic(line: BookLine, answer: string): PrismLineScore {
  const lineTokens = tokenizeContentWords(line.text);
  const answerSet = new Set(tokenizeContentWords(answer));

  if (lineTokens.length === 0 || answerSet.size === 0) {
    return { lineId: line.id, prob: 0, mode: 'deterministic-fallback' };
  }

  let matched = 0;
  for (const token of lineTokens) {
    if (answerSet.has(token)) matched += 1;
  }

  const recallRatio = matched / lineTokens.length;
  // Softly check numeric drift so mismatched numbers stay below ink.
  const lineNumbers = line.text.match(/\d+/g) ?? [];
  const answerNumbers = new Set(answer.match(/\d+/g) ?? []);
  const missingNumber = lineNumbers.some((n) => !answerNumbers.has(n));

  let rawProb = recallRatio;
  if (missingNumber && rawProb >= PRISM_THRESHOLDS.ink) {
    rawProb = PRISM_THRESHOLDS.ink - 0.05;
  }

  const prob = normalizeProb(rawProb);
  const evidence = extractEvidenceSentence(line.text, answer, 0.25);

  return {
    lineId: line.id,
    prob,
    evidence,
    mode: 'deterministic-fallback',
  };
}

interface PrismRemoteResponse {
  probabilities?: Array<{ lineId: string; prob: number }>;
}

/**
 * Call Sarvam Prism for calibrated per-line recall probabilities.
 * Falls back honestly to deterministic local scoring when SARVAM_API_KEY is missing
 * or upstream fails/times out.
 */
export async function scoreLinesWithPrism(
  answer: string,
  lines: BookLine[],
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<PrismLineScore[]> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return lines.map((line) => scoreLineDeterministic(line, answer));
  }

  const timeoutMs = options.timeoutMs ?? 1200;
  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const questions = lines.map(buildPrismQuestion);
    const response = await fetchFn(`${SARVAM_API_BASE}/v1/prism/mark`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        answer,
        questions,
        thresholds: PRISM_THRESHOLDS,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return lines.map((line) => scoreLineDeterministic(line, answer));
    }

    const payload = (await response.json()) as PrismRemoteResponse;
    const byId = new Map((payload.probabilities ?? []).map((item) => [item.lineId, item.prob]));

    return lines.map((line) => {
      const remoteProb = byId.get(line.id);
      if (typeof remoteProb !== 'number' || !Number.isFinite(remoteProb)) {
        return scoreLineDeterministic(line, answer);
      }
      return {
        lineId: line.id,
        prob: normalizeProb(remoteProb),
        evidence: extractEvidenceSentence(line.text, answer, 0.25),
        mode: 'prism',
      };
    });
  } catch {
    return lines.map((line) => scoreLineDeterministic(line, answer));
  } finally {
    clearTimeout(timer);
  }
}

/** Legacy starter helper kept for compatibility with early stubs. */
export async function scoreIdeasWithPrism(
  transcript: string,
  ideas: string[],
): Promise<boolean[]> {
  const syntheticLines: BookLine[] = ideas.map((text, idx) => ({
    id: `idea-${idx}`,
    ordinal: idx,
    chapter: 'Summary',
    text,
    lang: 'en',
  }));
  const scores = await scoreLinesWithPrism(transcript, syntheticLines);
  return scores.map((s) => s.prob >= PRISM_THRESHOLDS.ink && Boolean(s.evidence));
}
