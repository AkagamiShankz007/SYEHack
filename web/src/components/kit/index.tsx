import type { ButtonHTMLAttributes, ReactNode } from 'react';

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
      {title ? <h2 style={{ marginTop: 0, fontSize: 'var(--kb-text-lg)' }}>{title}</h2> : null}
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
    <div className="kb-sheet-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="kb-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 'var(--kb-text-lg)' }}>{title}</h2>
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
  const radius = 20;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (pct / 100) * circ;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }} aria-label={`${label}: ${pct}%`}>
      <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={radius} fill="none" stroke="var(--kb-border)" strokeWidth="5" />
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          stroke="var(--kb-ink)"
          strokeWidth="5"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 26 26)"
        />
      </svg>
      <span style={{ fontSize: 'var(--kb-text-sm)', fontWeight: 600 }}>{pct}%</span>
    </div>
  );
}

export function StreakFlame({ days }: { days: number }) {
  return (
    <span className="kb-badge" aria-label={`Current streak: ${days} days`}>
      <span aria-hidden="true">🔥</span> {days}d streak
    </span>
  );
}

export function HonestState({
  status,
  message,
  onRetry,
}: {
  status: 'loading' | 'empty' | 'error' | 'offline';
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="kb-card" role={status === 'error' ? 'alert' : 'status'}>
      <p style={{ margin: 0, color: 'var(--kb-ink-muted)', fontSize: 'var(--kb-text-sm)' }}>
        <strong>{status.toUpperCase()}:</strong> {message}
      </p>
      {onRetry ? (
        <div style={{ marginTop: 'var(--kb-space-2)' }}>
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}
