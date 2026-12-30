import { embedTexts, type EmbedKind } from '../sarvam/embeddings.ts';
import { callSarvamJudge, type JudgeResult, type UnavailableReason } from '../sarvam/judge.ts';

export type EmbedResult =
  | { ok: true; vectors: number[][]; requestId?: string }
  | { ok: false; reason: UnavailableReason; message?: string };

export interface SemanticProvider {
  embed(texts: string[], kind: EmbedKind, options?: { fetchImpl?: typeof fetch; visitorId?: string }): Promise<EmbedResult>;
  judge<T>(
    task: string,
    input: { system: string; user: string; validate: (parsed: unknown) => T | null; maxTokens?: number; timeoutMs?: number; fetchImpl?: typeof fetch; visitorId?: string },
  ): Promise<JudgeResult<T>>;
}

function classifyEmbedError(err: unknown): UnavailableReason {
  if (err && typeof err === 'object') {
    const code = (err as { code?: string }).code;
    const status = (err as { status?: number }).status;
    if (code === 'NO_KEY') return 'no_key';
    if (code === 'CREDITS_EXHAUSTED' || status === 402) return 'credits';
    if (code === 'RATE_LIMITED' && status === 503) return 'budget';
    if ((err as { name?: string }).name === 'AbortError' || (err as { name?: string }).name === 'TimeoutError') {
      return 'timeout';
    }
  }
  return 'upstream';
}

export const sarvamSemanticProvider: SemanticProvider = {
  async embed(texts, kind, options) {
    try {
      const res = await embedTexts(texts, kind, options);
      return { ok: true, vectors: res.vectors, requestId: res.requestId };
    } catch (err) {
      return {
        ok: false,
        reason: classifyEmbedError(err),
        message: err instanceof Error ? err.message : 'Embedding call failed',
      };
    }
  },
  async judge(_task, input) {
    return callSarvamJudge(input);
  },
};

let activeProvider: SemanticProvider = sarvamSemanticProvider;

export function getSemanticProvider(): SemanticProvider {
  return activeProvider;
}

export function setSemanticProvider(provider: SemanticProvider): void {
  activeProvider = provider;
}

export function resetSemanticProvider(): void {
  activeProvider = sarvamSemanticProvider;
}
