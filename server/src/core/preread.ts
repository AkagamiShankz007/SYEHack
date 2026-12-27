import type { BookLine, MarkResult } from '../../../packages/contracts/index.ts';
import { markLines } from './marking.ts';

/**
 * Pre-read diagnostic / pretesting effect (F20).
 * Reader predicts what a passage will cover before reading; scored through Chiranth's markLines().
 */

export interface PrereadResult {
  bookId: string;
  question: string;
  prediction: string;
  results: MarkResult[];
  baselineRecallPct: number;
}

export async function scorePrereadPrediction(input: {
  bookId: string;
  lines: BookLine[];
  prediction: string;
  question?: string;
}): Promise<PrereadResult> {
  const targetLines = input.lines.slice(0, 3);
  const question =
    input.question?.trim() ||
    `Before reading "${targetLines[0]?.chapter ?? 'this passage'}", what do you expect it to cover?`;

  const batch = await markLines(
    {
      bookId: input.bookId,
      lineIds: targetLines.map((l) => l.id),
      answer: input.prediction,
    },
    targetLines,
  );

  const avgProb =
    batch.results.length === 0
      ? 0
      : batch.results.reduce((sum, r) => sum + r.prob, 0) / batch.results.length;

  return {
    bookId: input.bookId,
    question,
    prediction: input.prediction,
    results: batch.results,
    baselineRecallPct: Math.round(avgProb * 100),
  };
}
