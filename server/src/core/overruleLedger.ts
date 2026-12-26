import { randomUUID } from 'node:crypto';
import type { MarkResult } from '../../../packages/contracts/index.ts';

export type OverruleResolution = 'ink' | 'amber' | 'null';

export interface OverruleEntry {
  id: string;
  bookId: string;
  lineId: string;
  originalProb: number;
  originalLabel: MarkResult['label'];
  newLabel: OverruleResolution;
  reason?: string;
  createdAt: string;
}

export interface FalseAmberStats {
  totalOverrules: number;
  amberToInkCount: number;
  amberConfirmedCount: number;
  falseAmberRate: number;
}

/**
 * Append-only reader-overrule ledger (F14).
 * Tracks every time a reader overrules or confirms an amber mark so false-amber
 * rates are measured honestly rather than guessed.
 */
class OverruleLedger {
  private readonly entries: OverruleEntry[] = [];

  record(input: {
    bookId: string;
    lineId: string;
    originalProb: number;
    originalLabel: MarkResult['label'];
    newLabel: OverruleResolution;
    reason?: string;
  }): OverruleEntry {
    const entry: OverruleEntry = {
      id: `ovr-${randomUUID().slice(0, 8)}`,
      bookId: input.bookId.trim(),
      lineId: input.lineId.trim(),
      originalProb: Math.min(1, Math.max(0, Number(input.originalProb.toFixed(3)))),
      originalLabel: input.originalLabel,
      newLabel: input.newLabel,
      ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, 240) } : {}),
      createdAt: new Date().toISOString(),
    };
    this.entries.push(entry);
    return entry;
  }

  list(bookId?: string): OverruleEntry[] {
    if (!bookId) return [...this.entries];
    return this.entries.filter((e) => e.bookId === bookId);
  }

  stats(bookId?: string): FalseAmberStats {
    const scoped = this.list(bookId);
    const amberToInkCount = scoped.filter(
      (e) => e.originalLabel === 'amber' && e.newLabel === 'ink',
    ).length;
    const amberConfirmedCount = scoped.filter(
      (e) => e.originalLabel === 'amber' && e.newLabel === 'amber',
    ).length;
    const totalAmberDecisions = amberToInkCount + amberConfirmedCount;

    return {
      totalOverrules: scoped.length,
      amberToInkCount,
      amberConfirmedCount,
      falseAmberRate:
        totalAmberDecisions === 0
          ? 0
          : Math.round((amberToInkCount / totalAmberDecisions) * 1000) / 1000,
    };
  }

  clear(): void {
    this.entries.length = 0;
  }
}

export const overruleLedger = new OverruleLedger();
