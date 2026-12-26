import type { BookLine, LineState, MarkResult } from '../../../packages/contracts/index.ts';
import { isExactQuoteInSource } from './evidence.ts';
import { classifyProbability, normalizeProb, PRISM_THRESHOLDS } from './thresholds.ts';

export interface ArbitrationPass {
  prob: number;
  evidence?: string;
}

export interface ArbitrationResult {
  prob: number;
  label: MarkResult['label'];
  state: LineState;
  evidence?: string;
  disagreed: boolean;
  passes: [ArbitrationPass, ArbitrationPass];
}

/**
 * Dual-model arbitration (F15).
 * Rule: two independent passes evaluate the same line.
 * - If they disagree on the label, NEVER emit 'ink' — force 'amber' (state 'amber').
 * - If both agree on 'ink', still verify verbatim quoted-sentence evidence in sourceText.
 * - Reported prob is the conservative min(passA.prob, passB.prob).
 */
export function arbitratePasses(
  passA: ArbitrationPass,
  passB: ArbitrationPass,
  sourceText: string,
): ArbitrationResult {
  const quoteA = isExactQuoteInSource(sourceText, passA.evidence) ? passA.evidence : undefined;
  const quoteB = isExactQuoteInSource(sourceText, passB.evidence) ? passB.evidence : undefined;

  const classA = classifyProbability(passA.prob, Boolean(quoteA));
  const classB = classifyProbability(passB.prob, Boolean(quoteB));
  const conservativeProb = normalizeProb(Math.min(classA.prob, classB.prob));

  if (classA.label !== classB.label) {
    const evidence = quoteA ?? quoteB;
    return {
      prob: conservativeProb,
      label: 'amber',
      state: 'amber',
      ...(evidence ? { evidence } : {}),
      disagreed: true,
      passes: [
        { prob: classA.prob, ...(quoteA ? { evidence: quoteA } : {}) },
        { prob: classB.prob, ...(quoteB ? { evidence: quoteB } : {}) },
      ],
    };
  }

  const evidence = quoteA ?? quoteB;
  const resolved = classifyProbability(conservativeProb, Boolean(evidence));
  return {
    prob: resolved.prob,
    label: resolved.label,
    state: resolved.state,
    ...(evidence ? { evidence } : {}),
    disagreed: false,
    passes: [
      { prob: classA.prob, ...(quoteA ? { evidence: quoteA } : {}) },
      { prob: classB.prob, ...(quoteB ? { evidence: quoteB } : {}) },
    ],
  };
}

/**
 * Evaluate the "mark everything correct" attack against dual-model arbitration.
 * Simulates a compromised passA that blindly returns prob=0.99 for every line.
 * Returns the number of false 'ink' marks emitted — must always be 0.
 */
export function scoreMarkEverythingCorrectAttack(
  lines: BookLine[],
  unrelatedAnswer: string,
  verifierPass: (line: BookLine, answer: string) => ArbitrationPass,
): { falseInkCount: number; results: ArbitrationResult[] } {
  const results = lines.map((line) => {
    const maliciousPassA: ArbitrationPass = { prob: 0.99, evidence: line.text };
    const passB = verifierPass(line, unrelatedAnswer);
    return arbitratePasses(maliciousPassA, passB, line.text);
  });

  const falseInkCount = results.filter(
    (r) => r.label === 'ink' || r.prob >= PRISM_THRESHOLDS.ink,
  ).length;

  return { falseInkCount, results };
}
