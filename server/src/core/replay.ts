import { createHash } from 'node:crypto';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { scoreLineDeterministic } from '../sarvam/prism.ts';
import { classifyProbability } from './thresholds.ts';
import { isExactQuoteInSource } from './evidence.ts';

export interface ReplayTurn {
  line: BookLine;
  answer: string;
}

export interface ReplayEntry {
  lineId: string;
  prob: number;
  label: 'ink' | 'amber' | 'null';
  evidence?: string;
}

export interface ReplayReport {
  deterministic: boolean;
  runs: number;
  hashes: string[];
  entries: ReplayEntry[];
}

function hashEntries(entries: ReplayEntry[]): string {
  return createHash('sha256').update(JSON.stringify(entries), 'utf8').digest('hex');
}

function runSinglePass(turns: ReplayTurn[]): ReplayEntry[] {
  return turns.map(({ line, answer }) => {
    const score = scoreLineDeterministic(line, answer);
    const hasEvidence = score.evidence ? isExactQuoteInSource(line.text, score.evidence) : false;
    const { label } = classifyProbability(score.prob, hasEvidence);
    return {
      lineId: line.id,
      prob: score.prob,
      label,
      ...(score.evidence ? { evidence: score.evidence } : {}),
    };
  });
}

/**
 * F29 — Deterministic replay harness:
 * Replays recorded turns `runs` times and verifies byte-identical SHA-256 hashes,
 * proving zero hidden randomness in the local marking pipeline.
 */
export function runDeterministicReplay(turns: ReplayTurn[], runs = 3): ReplayReport {
  const safeRuns = Math.max(2, Math.min(10, Math.floor(runs)));
  const hashes: string[] = [];
  let baseline: ReplayEntry[] = [];

  for (let i = 0; i < safeRuns; i += 1) {
    const entries = runSinglePass(turns);
    hashes.push(hashEntries(entries));
    if (i === 0) baseline = entries;
  }

  const deterministic = hashes.every((h) => h === hashes[0]);
  return {
    deterministic,
    runs: safeRuns,
    hashes,
    entries: baseline,
  };
}
