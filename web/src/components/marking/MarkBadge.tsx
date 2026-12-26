import type { MarkResult } from '../../../../packages/contracts/index.ts';

export interface MarkBadgeProps {
  label: MarkResult['label'];
  prob: number;
  latencyMs?: number;
}

const BADGE_STYLES: Record<MarkResult['label'], { bg: string; color: string; border: string; text: string }> = {
  ink: {
    bg: 'var(--kb-ink)',
    color: 'var(--kb-paper)',
    border: 'var(--kb-ink)',
    text: 'ink',
  },
  amber: {
    bg: 'var(--kb-amber-bg)',
    color: 'var(--kb-amber)',
    border: 'var(--kb-amber)',
    text: 'amber',
  },
  null: {
    bg: 'var(--kb-paper-muted)',
    color: 'var(--kb-ink-muted)',
    border: 'var(--kb-border)',
    text: 'null',
  },
};

/**
 * <MarkBadge> (F2)
 * Displays the exact label (ink / amber / null) and exact probability returned by Prism.
 * Never re-interprets or softens the underlying probability.
 */
export function MarkBadge({ label, prob, latencyMs }: MarkBadgeProps) {
  const safeProb = Number.isFinite(prob) ? Math.min(1, Math.max(0, prob)) : 0;
  const formattedProb = safeProb.toFixed(3);
  const style = BADGE_STYLES[label];
  const latencyLabel = typeof latencyMs === 'number' && latencyMs >= 0 ? ` · ${Math.round(latencyMs)} ms` : '';

  return (
    <span
      className="kb-badge"
      role="status"
      aria-label={`Mark ${style.text}, probability ${formattedProb}${latencyLabel}`}
      style={{
        background: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span>{style.text}</span>
      <span aria-hidden="true">·</span>
      <span>p={formattedProb}</span>
    </span>
  );
}
