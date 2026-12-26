import { useState } from 'react';
import type { MarkResult } from '../../../../packages/contracts/index.ts';
import { Button } from '../kit/index.tsx';

export interface OverrulePanelProps {
  bookId: string;
  lineId: string;
  originalProb: number;
  originalLabel: MarkResult['label'];
  onResolved?: (newLabel: 'ink' | 'amber') => void;
}

/**
 * <OverrulePanel> (F14)
 * Lets the reader challenge or confirm an amber mark against the overrule ledger.
 * Shows honest state when the backend is unreachable (never fakes persistence).
 */
export function OverrulePanel({
  bookId,
  lineId,
  originalProb,
  originalLabel,
  onResolved,
}: OverrulePanelProps) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [choice, setChoice] = useState<'ink' | 'amber' | null>(null);

  if (originalLabel !== 'amber') return null;

  async function submitDecision(newLabel: 'ink' | 'amber') {
    setStatus('saving');
    setMessage(null);
    try {
      const res = await fetch('http://localhost:3001/api/overrules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId,
          lineId,
          originalProb,
          originalLabel,
          newLabel,
          reason: newLabel === 'ink' ? 'reader confirmed recall' : 'reader kept amber',
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setChoice(newLabel);
      setStatus('saved');
      setMessage(
        newLabel === 'ink'
          ? 'Recorded in ledger: overruled to ink.'
          : 'Recorded in ledger: confirmed amber.',
      );
      onResolved?.(newLabel);
    } catch {
      setChoice(newLabel);
      setStatus('error');
      setMessage('Ledger server unreachable; choice not persisted yet.');
    }
  }

  return (
    <div
      role="group"
      aria-label="False-amber overrule controls"
      style={{
        marginTop: 'var(--kb-space-2)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--kb-space-1)',
      }}
    >
      <div style={{ display: 'flex', gap: 'var(--kb-space-2)', flexWrap: 'wrap' }}>
        <Button
          variant={choice === 'ink' ? 'primary' : 'secondary'}
          disabled={status === 'saving'}
          onClick={() => void submitDecision('ink')}
          aria-label="Overrule amber mark to ink"
        >
          Overrule → ink
        </Button>
        <Button
          variant={choice === 'amber' ? 'primary' : 'secondary'}
          disabled={status === 'saving'}
          onClick={() => void submitDecision('amber')}
          aria-label="Confirm amber mark"
        >
          Keep amber
        </Button>
      </div>
      {message ? (
        <span
          role={status === 'error' ? 'alert' : 'status'}
          style={{
            fontSize: 'var(--kb-text-xs)',
            color: status === 'error' ? 'var(--kb-danger)' : 'var(--kb-ink-muted)',
          }}
        >
          {message}
        </span>
      ) : null}
    </div>
  );
}
