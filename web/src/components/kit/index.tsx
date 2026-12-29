import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from '../Icon.tsx';

export function Button({
  variant = 'primary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
}) {
  return (
    <button
      type="button"
      className={`kb-btn ${variant === 'secondary' ? 'kb-btn--secondary' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="kb-card">
      {title ? (
        <h2
          style={{
            marginTop: 0,
            marginBottom: 'var(--kb-space-3)',
            fontSize: 'var(--kb-text-heading)',
            fontWeight: 700,
            color: 'var(--kb-text-primary)',
          }}
        >
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="kb-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="kb-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <h2 style={{ margin: 0, fontSize: 'var(--kb-text-title)', fontWeight: 700 }}>{title}</h2>
          <Button variant="secondary" onClick={onClose} aria-label="Close sheet">
            Close
          </Button>
        </div>
        <div style={{ marginTop: 'var(--kb-space-4)' }}>{children}</div>
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="kb-toast" role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function ProgressRing({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));
  const radius = 24;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (pct / 100) * circ;

  return (
    <div
      style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}
      aria-label={`${label}: ${pct}%`}
    >
      <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={radius} fill="none" stroke="var(--kb-bg-overlay)" strokeWidth="6" />
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke="var(--kb-accent-primary)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 30 30)"
        />
        <text
          x="30"
          y="34"
          textAnchor="middle"
          fill="var(--kb-text-primary)"
          style={{ fontFamily: 'var(--kb-font-mono)', fontSize: '12px', fontWeight: 600 }}
        >
          {pct}%
        </text>
      </svg>
    </div>
  );
}

export function StreakFlame({ days }: { days: number }) {
  return (
    <span
      className="kb-badge"
      aria-label={`Current streak: ${days} days`}
      style={{
        background: 'var(--kb-recall-amber-bg)',
        color: 'var(--kb-recall-amber)',
        borderColor: 'rgba(255, 176, 32, 0.35)',
      }}
    >
      <Icon name="fire" size={14} /> {days}d streak
    </span>
  );
}

const HONEST_STYLES = {
  loading: {
    border: 'var(--kb-border-subtle)',
    bg: 'var(--kb-bg-surface)',
    color: 'var(--kb-text-secondary)',
  },
  empty: {
    border: 'var(--kb-border-subtle)',
    bg: 'var(--kb-bg-surface)',
    color: 'var(--kb-text-secondary)',
  },
  error: {
    border: 'var(--kb-state-error)',
    bg: 'var(--kb-state-error-bg)',
    color: 'var(--kb-state-error)',
  },
  offline: {
    border: 'var(--kb-state-offline)',
    bg: 'var(--kb-state-offline-bg)',
    color: 'var(--kb-state-offline)',
  },
} as const;

export function HonestState({
  status,
  message,
  onRetry,
}: {
  status: 'loading' | 'empty' | 'error' | 'offline';
  message: string;
  onRetry?: () => void;
}) {
  const s = HONEST_STYLES[status];
  return (
    <div
      role={status === 'error' ? 'alert' : 'status'}
      style={{
        padding: '12px 14px',
        borderRadius: 'var(--kb-radius)',
        border: `1px solid ${s.border}`,
        background: s.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-primary)' }}>
        <strong
          className="kb-mono"
          style={{ color: s.color, marginRight: '6px', letterSpacing: '0.04em' }}
        >
          {status.toUpperCase()}
        </strong>
        {message}
      </p>
      {onRetry ? (
        <div>
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}
