import type { MarkResult } from '../../../../packages/contracts/index.ts';

export interface EvidenceChipProps {
  evidence?: string;
  label: MarkResult['label'];
  prob: number;
}

const THRESHOLD_HINT: Record<MarkResult['label'], string> = {
  ink: '≥ 0.850 + quote',
  amber: '0.750–0.849 / unverified',
  null: '< 0.750 (no claim)',
};

/**
 * <EvidenceChip> (F3 / F13)
 * Renders the exact quoted sentence from the book backing a mark,
 * or an honest empty state when no verbatim sentence matched.
 */
export function EvidenceChip({ evidence, label, prob }: EvidenceChipProps) {
  const trimmedQuote = typeof evidence === 'string' ? evidence.trim() : '';
  const hasQuote = trimmedQuote.length > 0;
  const safeProb = Number.isFinite(prob) ? Math.min(1, Math.max(0, prob)).toFixed(3) : '0.000';

  return (
    <div
      role="note"
      aria-label={hasQuote ? `Evidence quote: ${trimmedQuote}` : 'No verbatim evidence matched'}
      style={{
        marginTop: 'var(--kb-space-2)',
        padding: 'var(--kb-space-2) var(--kb-space-3)',
        borderRadius: 'var(--kb-radius)',
        border: `1px solid ${label === 'amber' ? 'var(--kb-amber)' : 'var(--kb-border)'}`,
        background: label === 'amber' ? 'var(--kb-amber-bg)' : 'var(--kb-paper-elevated)',
        fontSize: 'var(--kb-text-xs)',
        color: 'var(--kb-ink-muted)',
      }}
    >
      {hasQuote ? (
        <blockquote
          style={{
            margin: 0,
            fontFamily: 'var(--kb-font-serif)',
            fontSize: 'var(--kb-text-sm)',
            color: 'var(--kb-ink)',
          }}
        >
          &ldquo;{trimmedQuote}&rdquo;
        </blockquote>
      ) : (
        <p style={{ margin: 0 }}>No verbatim quote matched from the book.</p>
      )}
      <div
        style={{
          marginTop: 'var(--kb-space-1)',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 'var(--kb-space-2)',
          flexWrap: 'wrap',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>Rule: {THRESHOLD_HINT[label]}</span>
        <span>p={safeProb}</span>
      </div>
    </div>
  );
}
