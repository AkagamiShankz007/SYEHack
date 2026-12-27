import {
  classifySarvamHttpError,
  getSarvamApiKey,
  isCreditsBreakerOpen,
  recordUsage,
  SARVAM_API_BASE,
  SARVAM_RATES_INR,
  SarvamApiError,
} from './client.ts';

export interface ModuleArtifacts {
  ideas: string[];
  summary: string;
  quiz: Array<{
    q: string;
    options: [string, string, string, string];
    answerIndex: number;
    evidenceLineId: string;
  }>;
  requestId?: string;
}

/**
 * Sarvam 105B — chat completions with reasoning_effort:"none" and structured JSON output (§3).
 * Generates 8-15 ideas, a <=60-word summary, and 3 grounded quiz cards for a module.
 */
export async function generateModuleArtifacts(
  moduleText: string,
  lineIds: string[],
  options: { fetchImpl?: typeof fetch } = {},
): Promise<ModuleArtifacts> {
  if (isCreditsBreakerOpen()) {
    throw new SarvamApiError('CREDITS_EXHAUSTED', 402, 'Sarvam credits breaker is open');
  }
  const apiKey = getSarvamApiKey();
  const fetchFn = options.fetchImpl ?? fetch;

  const callChat = async (responseFormat: Record<string, unknown>) =>
    fetchFn(`${SARVAM_API_BASE}/v2/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        model: 'sarvam-105b',
        reasoning_effort: 'none',
        max_tokens: 2048,
        messages: [
          {
            role: 'system',
            content:
              'Return JSON with keys: ideas (array of 8-15 concise bullet strings), summary (<=60 words), quiz (array of 3 objects with q, options[4], answerIndex 0-3, evidenceLineId from provided IDs).',
          },
          {
            role: 'user',
            content: `Allowed line IDs: ${lineIds.slice(0, 30).join(', ')}\n\nPassage:\n${moduleText.slice(0, 6000)}`,
          },
        ],
        response_format: responseFormat,
      }),
      signal: AbortSignal.timeout(25000),
    });

  const startedAt = performance.now();
  let res = await callChat({ type: 'json_object' });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw classifySarvamHttpError(res.status, errText, res.headers);
  }

  let data = (await res.json()) as {
    id?: string;
    choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  let content = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content && data.choices?.[0]?.finish_reason === 'length') {
    res = await callChat({ type: 'json_object' });
    if (res.ok) {
      data = (await res.json()) as typeof data;
      content = data.choices?.[0]?.message?.content?.trim() ?? '';
    }
  }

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
    ok: true,
  });

  if (!content) {
    throw new Error('Sarvam 105B returned empty content');
  }

  const parsed = JSON.parse(content) as Partial<ModuleArtifacts>;
  if (!Array.isArray(parsed.ideas) || typeof parsed.summary !== 'string' || !Array.isArray(parsed.quiz)) {
    throw new Error('Sarvam 105B response failed schema validation');
  }

  return {
    ideas: parsed.ideas.map(String).slice(0, 15),
    summary: parsed.summary,
    quiz: parsed.quiz.slice(0, 3) as ModuleArtifacts['quiz'],
    requestId: data.id,
  };
}
