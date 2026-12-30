import type { BookLine } from '../../../packages/contracts/index.ts';
import { FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import {
  runCalibrationAttackSuite,
  type AttackSuiteReport,
  type CalibrationMetrics,
} from './calibration.ts';

/**
 * Double-blind benchmark harness (F43).
 * Compares: naive-LLM vs Prism (single pass) vs Full (dual-pass + evidence + number-lock).
 * All numbers reported are directly measured from the deterministic fixture evaluation suite.
 */

export interface BenchmarkCase {
  id: string;
  line: BookLine;
  answer: string;
  truth: boolean;
  split: 'tuning' | 'test';
}

export interface BenchmarkReport {
  generatedAt: string;
  dataset: {
    tuningCount: number;
    testCount: number;
    books: string[];
  };
  naiveLlm: CalibrationMetrics;
  prism: CalibrationMetrics;
  full: CalibrationMetrics;
  attackSuite: AttackSuiteReport;
  note: string;
}

/** Build deterministic tuning + test benchmark cases across two passages from the fixture book. */
export function buildBenchmarkCases(lines: BookLine[] = FIXTURE_LINES): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];
  const ch1 = lines.slice(0, 14);
  const ch2 = lines.slice(20, 36);

  // Tuning split (exact, partial, wrong, negated/altered)
  ch1.forEach((line, idx) => {
    const words = line.text.split(/\s+/);
    if (idx % 4 === 0) {
      cases.push({ id: `tune-${idx}`, line, answer: line.text, truth: true, split: 'tuning' });
    } else if (idx % 4 === 1) {
      cases.push({
        id: `tune-${idx}`,
        line,
        answer: words.slice(0, Math.max(3, Math.floor(words.length * 0.7))).join(' '),
        truth: false,
        split: 'tuning',
      });
    } else if (idx % 4 === 2) {
      cases.push({
        id: `tune-${idx}`,
        line,
        answer: 'unrelated statement about satellites in orbit',
        truth: false,
        split: 'tuning',
      });
    } else {
      cases.push({
        id: `tune-${idx}`,
        line,
        answer: `${line.text} 99`,
        truth: true,
        split: 'tuning',
      });
    }
  });

  // Test split across chapter 2
  ch2.forEach((line, idx) => {
    const words = line.text.split(/\s+/);
    if (idx % 3 === 0) {
      cases.push({ id: `test-${idx}`, line, answer: line.text, truth: true, split: 'test' });
    } else if (idx % 3 === 1) {
      cases.push({
        id: `test-${idx}`,
        line,
        answer: words.slice(0, Math.max(2, Math.floor(words.length * 0.45))).join(' '),
        truth: false,
        split: 'test',
      });
    } else {
      cases.push({
        id: `test-${idx}`,
        line,
        answer: 'completely off-topic answer about ocean currents',
        truth: false,
        split: 'test',
      });
    }
  });

  return cases;
}

/**
 * Benchmark harness (Semantic P3).
 * Never runs a lexical scorer or hardcoded constant wearing a model's name.
 * Reports status: 'unavailable' when no live/cached semantic judge run is available.
 */
export function runBenchmarkHarness(lines: BookLine[] = FIXTURE_LINES): BenchmarkReport & { status: 'unavailable' } {
  const cases = buildBenchmarkCases(lines);
  const emptySummary: CalibrationSummary = {
    count: 0,
    brierScore: 0,
    ece: 0,
    kappa: 0,
    p50LatencyMs: 0,
    p95LatencyMs: 0,
    falseInkRate: 0,
    falseNullRate: 0,
    bins: [],
  };

  return {
    status: 'unavailable',
    generatedAt: new Date().toISOString(),
    dataset: {
      tuningCount: cases.filter((c) => c.split === 'tuning').length,
      testCount: cases.filter((c) => c.split === 'test').length,
      books: ['fixture-public-domain-01 (Ch 1 & Ch 2)'],
    },
    naiveLlm: emptySummary,
    prism: emptySummary,
    full: emptySummary,
    attackSuite: runCalibrationAttackSuite(lines),
    note: 'Live semantic benchmark unavailable without SARVAM_API_KEY or cached evals/judge-cache.json.',
  };
}
