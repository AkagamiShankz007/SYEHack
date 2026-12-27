import { useState } from 'react';
import type { MarkResult } from '../../../../packages/contracts/index.ts';
import { API_BASE } from '../../lib/apiBase.ts';
import { Button } from '../kit/index.tsx';

export interface OverrulePanelProps {
  bookId: string;
  lineId: string;
  originalProb: number;
  originalLabel: MarkResult['label'];
  onResolved?: (newLabel: 'ink' | 'amber') => void;
}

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
      const res = await fetch(`${API_BASE}/api/overrules`, {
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setChoice(newLabel);
      setStatus('saved');
      setMessage(
        newLabel === 'ink'
          ? 'Saved to ledger: overruled to ink.'
          : 'Saved to ledger: kept amber.',
      );
      onResolved?.(newLabel);
    } catch {
      setChoice(newLabel);
      setStatus('error');
      setMessage('Ledger server unreachable; choice not persisted.');
    }
  }

  return (
    <div
      role="group"
      aria-label="False-amber overrule controls"
      style={{
        marginTop: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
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
          aria-label="Keep amber mark"
        >
          Keep amber
        </Button>
      </div>
      {message ? (
        <span
          role={status === 'error' ? 'alert' : 'status'}
          className="kb-mono"
          style={{
            fontSize: 'var(--kb-text-mono)',
            color: status === 'error' ? 'var(--kb-state-error)' : 'var(--kb-accent-primary)',
          }}
        >
          {message}
        </span>
      ) : null}
    </div>
  );
}
