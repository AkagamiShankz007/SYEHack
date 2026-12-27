import type { MarkResult } from '../../../../packages/contracts/index.ts';

export interface MarkBadgeProps {
  label: MarkResult['label'];
  prob: number;
  latencyMs?: number;
}

const BADGE_STYLES: Record<MarkResult['label'], { bg: string; color: string; border: string; text: string }> = {
  ink: {
    bg: 'var(--kb-recall-ink-bg)',
    color: 'var(--kb-recall-ink)',
    border: 'rgba(127, 168, 255, 0.45)',
    text: 'ink',
  },
  amber: {
    bg: 'var(--kb-recall-amber-bg)',
    color: 'var(--kb-recall-amber)',
    border: 'rgba(255, 176, 32, 0.45)',
    text: 'amber',
  },
  null: {
    bg: 'var(--kb-recall-null-bg)',
    color: 'var(--kb-recall-null)',
    border: 'var(--kb-border-subtle)',
    text: 'null',
  },
};

export function MarkBadge({ label, prob, latencyMs }: MarkBadgeProps) {
  const safeProb = Number.isFinite(prob) ? Math.min(1, Math.max(0, prob)) : 0;
  const formattedProb = safeProb.toFixed(3);
  const style = BADGE_STYLES[label];
  const latencyLabel = typeof latencyMs === 'number' && latencyMs >= 0 ? ` · ${Math.round(latencyMs)} ms` : '';

  return (
    <span
      className="kb-badge kb-mono"
      role="status"
      aria-label={`Mark ${style.text}, probability ${formattedProb}${latencyLabel}`}
      style={{
        background: style.bg,
        color: style.color,
        borderColor: style.border,
      }}
    >
      <span>{style.text}</span>
      <span aria-hidden="true">·</span>
      <span>p={formattedProb}</span>
    </span>
  );
}
