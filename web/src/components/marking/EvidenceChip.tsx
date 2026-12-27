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

export function EvidenceChip({ evidence, label, prob }: EvidenceChipProps) {
  const trimmedQuote = typeof evidence === 'string' ? evidence.trim() : '';
  const hasQuote = trimmedQuote.length > 0;
  const safeProb = Number.isFinite(prob) ? Math.min(1, Math.max(0, prob)).toFixed(3) : '0.000';

  const borderColor =
    label === 'ink'
      ? 'rgba(127, 168, 255, 0.45)'
      : label === 'amber'
        ? 'rgba(255, 176, 32, 0.45)'
        : 'var(--kb-border-subtle)';

  return (
    <div
      role="note"
      aria-label={hasQuote ? `Evidence quote: ${trimmedQuote}` : 'No verbatim evidence matched'}
      style={{
        marginTop: '8px',
        padding: '10px 12px',
        borderRadius: 'var(--kb-radius)',
        border: `1px solid ${borderColor}`,
        background: 'var(--kb-bg-raised)',
        fontSize: 'var(--kb-text-caption)',
        color: 'var(--kb-text-secondary)',
      }}
    >
      {hasQuote ? (
        <blockquote
          style={{
            margin: 0,
            fontFamily: 'var(--kb-font-serif)',
            fontSize: 'var(--kb-text-quote)',
            color: 'var(--kb-text-primary)',
            lineHeight: 1.5,
          }}
        >
          &ldquo;{trimmedQuote}&rdquo;
        </blockquote>
      ) : (
        <p style={{ margin: 0, color: 'var(--kb-text-muted)' }}>No verbatim quote matched from the book.</p>
      )}
      <div
        className="kb-mono"
        style={{
          marginTop: '6px',
          display: 'flex',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
          color: 'var(--kb-text-muted)',
        }}
      >
        <span>{THRESHOLD_HINT[label]}</span>
        <span>p={safeProb}</span>
      </div>
    </div>
  );
}
