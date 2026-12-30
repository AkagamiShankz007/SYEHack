import { createHash } from 'node:crypto';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { isExactQuoteInSource } from './evidence.ts';
import { applyNumberQuoteLock } from './numberLock.ts';
import { classifyProbability } from './thresholds.ts';

export interface ReplayTurn {
  line: BookLine;
  answer: string;
  /** Recorded judge probability (from Prism / semantic pass). */
  recordedProb: number;
  /** Recorded verbatim evidence candidate. */
  recordedEvidence?: string;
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

function runGuardrailPass(turns: ReplayTurn[]): ReplayEntry[] {
  return turns.map(({ line, answer, recordedProb, recordedEvidence }) => {
    const grounded = isExactQuoteInSource(line.text, recordedEvidence);
    const { prob, label, state } = classifyProbability(recordedProb, grounded);
    const locked = applyNumberQuoteLock(line.text, answer, {
      lineId: line.id,
      prob,
      label,
      ...(grounded && recordedEvidence ? { evidence: recordedEvidence } : {}),
      state,
      latencyMs: 0,
    }).result;
    return {
      lineId: locked.lineId,
      prob: locked.prob,
      label: locked.label,
      ...(locked.evidence ? { evidence: locked.evidence } : {}),
    };
  });
}

/**
 * F29 / Semantic P3: Deterministic guardrail replay harness.
 * Replays recorded judge outputs through evidence verification, thresholds, and number lock,
 * verifying byte-identical SHA-256 hashes across runs.
 */
export function runDeterministicReplay(turns: ReplayTurn[], runs = 3): ReplayReport {
  const safeRuns = Math.max(2, Math.min(10, Math.floor(runs)));
  const hashes: string[] = [];
  let baseline: ReplayEntry[] = [];

  for (let i = 0; i < safeRuns; i += 1) {
    const entries = runGuardrailPass(turns);
    hashes.push(hashEntries(entries));
    if (i === 0) baseline = entries;
  }

  return {
    deterministic: hashes.every((h) => h === hashes[0]),
    runs: safeRuns,
    hashes,
    entries: baseline,
  };
}
