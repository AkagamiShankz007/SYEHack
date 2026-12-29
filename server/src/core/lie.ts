import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from '../sarvam/client.ts';
import { scoreLinesWithPrism } from '../sarvam/prism.ts';
import { detectNumberOrQuoteDrift, extractNumbers } from './numberLock.ts';

export type LieKind = 'number' | 'name' | 'place' | 'direction';

export interface Lie {
  summary: string;
  error: {
    kind: LieKind;
    wrong: string;
    right: string;
  };
  source: '105b' | 'template';
  requestId?: string;
}

export type LieVerifyOutcome = 'caught' | 'corrected_true' | 'unsupported' | 'give_up';

export interface LieVerifyResult {
  outcome: LieVerifyOutcome;
  wrong: string;
  right: string;
  message: string;
  requestId?: string;
}

const lieCache = new Map<string, Lie>();

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countSentences(text: string): number {
  return text
    .split(/[.!?।]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Pure validator implementing AAG v4 Appendix D.2 verbatim. */
export function validateLie(lie: Pick<Lie, 'summary' | 'error'>, section: string): { ok: true } | { ok: false; reason: string } {
  const s = normalise(lie.summary);
  const w = normalise(lie.error.wrong);
  const r = normalise(lie.error.right);
  if (!w || !r || w === r) return { ok: false, reason: 'wrong and right are the same' };
  if (!s.includes(w)) return { ok: false, reason: 'the summary does not say the wrong value' };
  if (s.includes(r)) return { ok: false, reason: 'the summary also says the true value' };
  if (!normalise(section).includes(r)) return { ok: false, reason: 'the true value is not in the text' };
  const sc = countSentences(lie.summary);
  if (sc < 3 || sc > 4) return { ok: false, reason: 'length' };
  if (countWords(lie.summary) > 70) return { ok: false, reason: 'length' };
  return { ok: true };
}

/** Deterministic template fallback implementing AAG v4 Appendix D.3. */
export function buildTemplateLie(section: string): Lie | null {
  const sentences = section
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length === 0) return null;

  const numbers = extractNumbers(section);
  if (numbers.length > 0) {
    const right = numbers[0];
    const numVal = Number(right);
    let wrong: string;
    if (Number.isFinite(numVal)) {
      if (/^\d{4}$/.test(right)) wrong = String(numVal + 1);
      else if (numVal < 100) wrong = String(numVal * 2);
      else wrong = String(numVal + 10);
    } else {
      wrong = `${right}1`;
    }

    const window = sentences.slice(0, Math.min(4, sentences.length));
    while (window.length < 3) {
      window.push('That is how the account records the event.');
    }
    const joined = window.join(' ');
    const summary = joined.replace(new RegExp(`\\b${right.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), wrong);

    return {
      summary,
      error: { kind: 'number', wrong, right },
      source: 'template',
    };
  }

  // Fallback for sections without numbers: swap first two capitalized proper names
  const names = [...new Set((section.match(/\b[A-Z][a-z]{3,}\b/g) ?? []).filter((w) => !['When', 'Then', 'Along', 'Seeing', 'This', 'That'].includes(w)))];
  if (names.length >= 2) {
    const [right, wrong] = names;
    const window = sentences.slice(0, Math.min(4, sentences.length));
    while (window.length < 3) {
      window.push('That is how the story unfolds.');
    }
    const summary = window.join(' ').replace(new RegExp(`\\b${right}\\b`, 'g'), wrong);
    return {
      summary,
      error: { kind: 'name', wrong, right },
      source: 'template',
    };
  }

  return null;
}

const SYSTEM_PROMPT = `You write a short spoken summary of a passage with exactly one factual error. Rules: three or four sentences; at most 70 words; plain spoken language; confident; no hedging; never mention that there is an error. The error is one specific thing the passage states — a number, a name, a place or a direction. Return JSON only, in the form {"summary": "...", "error": {"kind": "number|name|place|direction", "wrong": "<what the summary says>", "right": "<what the passage says>"}}.`;

const WORKED_EXAMPLE = `Passage: The lighthouse was built in 1887 and stands 41 metres tall. Its lamp was lit for the first time on 2 March 1888.
Answer: {"summary": "The lighthouse was built in 1897 and stands 41 metres tall. Its lamp was lit for the first time on 2 March 1888. It is the oldest working light on the coast.", "error": {"kind": "number", "wrong": "1897", "right": "1887"}}`;

export async function generateLie(
  cacheKey: string,
  sectionText: string,
  options: { forceFresh?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<Lie | null> {
  if (!options.forceFresh && lieCache.has(cacheKey)) {
    return lieCache.get(cacheKey)!;
  }

  if (process.env.SARVAM_API_KEY && !isCreditsBreakerOpen()) {
    const apiKey = getSarvamApiKey();
    const fetchFn = options.fetchImpl ?? fetch;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const startedAt = performance.now();
        const res = await fetchFn(`${SARVAM_API_BASE}/v2/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-subscription-key': apiKey,
          },
          body: JSON.stringify({
            model: 'sarvam-105b',
            reasoning_effort: 'none',
            max_tokens: attempt === 0 ? 400 : 800,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: `${SYSTEM_PROMPT}\n\nExample:\n${WORKED_EXAMPLE}` },
              { role: 'user', content: sectionText.slice(0, 4000) },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          classifySarvamHttpError(res.status, errText, res.headers);
          continue;
        }

        const data = (await res.json()) as {
          id?: string;
          choices?: Array<{ message?: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const rawContent = data.choices?.[0]?.message?.content?.trim();
        const inTok = data.usage?.prompt_tokens ?? 0;
        const outTok = data.usage?.completion_tokens ?? 0;
        recordUsage({
          product: 'sarvam-105b',
          model: 'sarvam-105b',
          requestId: data.id,
          inputTokens: inTok,
          outputTokens: outTok,
          latencyMs: Math.round(performance.now() - startedAt),
          estimatedInr:
            (inTok / 1_000_000) * SARVAM_RATES_INR.llm105bInputPer1M +
            (outTok / 1_000_000) * SARVAM_RATES_INR.llm105bOutputPer1M,
          ok: Boolean(rawContent),
        });

        if (!rawContent) continue;
        const parsed = JSON.parse(rawContent) as {
          summary?: string;
          error?: { kind?: LieKind; wrong?: string; right?: string };
        };
        if (!parsed.summary || !parsed.error?.wrong || !parsed.error?.right || !parsed.error?.kind) continue;

        const candidate: Lie = {
          summary: parsed.summary,
          error: {
            kind: parsed.error.kind,
            wrong: String(parsed.error.wrong),
            right: String(parsed.error.right),
          },
          source: '105b',
          requestId: data.id,
        };

        const valid = validateLie(candidate, sectionText);
        if (!valid.ok) continue;

        if (candidate.error.kind === 'number') {
          const drift = detectNumberOrQuoteDrift(sectionText, candidate.summary);
          if (!drift.hasDrift) continue;
        }

        lieCache.set(cacheKey, candidate);
        return candidate;
      } catch (err) {
        if (err instanceof SarvamApiError && err.code === 'CREDITS_EXHAUSTED') break;
      }
    }
  }

  const fallback = buildTemplateLie(sectionText);
  if (fallback) lieCache.set(cacheKey, fallback);
  return fallback;
}

export async function verifyLieCorrection(
  sectionText: string,
  lie: Lie,
  correction: string,
  giveUp = false,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<LieVerifyResult> {
  const { wrong, right } = lie.error;
  if (giveUp) {
    return {
      outcome: 'give_up',
      wrong,
      right,
      message: `Here is the lie: ${wrong}. The text says ${right}.`,
    };
  }

  const normCorr = normalise(correction);
  const normRight = normalise(right);
  const normWrong = normalise(wrong);

  if (normCorr.includes(normRight) && !normCorr.includes(normWrong)) {
    return {
      outcome: 'caught',
      wrong,
      right,
      message: `You caught it — the book said ${wrong}, the text says ${right}.`,
    };
  }

  if (process.env.SARVAM_API_KEY && !isCreditsBreakerOpen()) {
    try {
      const scores = await scoreLinesWithPrism(
        correction,
        [{ id: 'lie-check', ordinal: 0, chapter: 'lie', text: `The true fact is: ${right} (not ${wrong}).`, lang: 'en' }],
        options,
      );
      const score = scores[0];
      if (score && score.prob >= 0.78) {
        return {
          outcome: 'caught',
          wrong,
          right,
          message: `You caught it — the book said ${wrong}, the text says ${right}.`,
          requestId: score.requestId,
        };
      }
    } catch {
      // Fall through to deterministic check against section
    }
  }

  // Distinguish correcting something true vs stating something unsupported
  const corrNumbers = extractNumbers(correction);
  const secNumbers = new Set(extractNumbers(sectionText));
  if (corrNumbers.length > 0 && corrNumbers.some((n) => secNumbers.has(n))) {
    return {
      outcome: 'corrected_true',
      wrong,
      right,
      message: 'That part was true. Listen again.',
    };
  }

  return {
    outcome: 'unsupported',
    wrong,
    right,
    message: 'That is not what the text says either. The lie is still there.',
  };
}
