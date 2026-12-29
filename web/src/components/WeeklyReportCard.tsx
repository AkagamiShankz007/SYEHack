export interface WeeklyReportView {
  windowDays: number;
  booksStored: number;
  sessionsTracked: number;
  linesInked: number;
  linesAmber: number;
  linesNull?: number;
  retentionRatio: number;
  avgHesit: number | null;
  dailyBars?: number[]; // optional real per-day values
}

export function WeeklyReportCard({ report }: { report: WeeklyReportView }) {
  const retentionPct = Math.round(report.retentionRatio * 100);
  const bars = Array.isArray(report.dailyBars) && report.dailyBars.length > 0 ? report.dailyBars : null;
  const maxBar = bars ? Math.max(1, ...bars) : 1;

  return (
    <section
      aria-label={`Weekly retention report (${report.windowDays} days)`}
      style={{
        background: 'var(--kb-accent-primary)',
        color: 'var(--kb-accent-on)',
        borderRadius: 'var(--kb-radius-lg)',
        padding: 'var(--kb-space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 'var(--kb-text-label)', fontWeight: 700 }}>
          Weekly Report ({report.windowDays}d)
        </span>
        <span className="kb-mono" style={{ fontSize: 'var(--kb-text-mono)', opacity: 0.75 }}>
          {report.sessionsTracked} sessions
        </span>
      </div>

      <div className="kb-mono" style={{ fontSize: 'var(--kb-text-mono-lg)', fontWeight: 700, lineHeight: 1.1 }}>
        {retentionPct}% retention
      </div>

      {bars ? (
        <div
          aria-label="Daily recall bars"
          style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', height: '48px' }}
        >
          {bars.map((val, idx) => (
            <div
              key={idx}
              style={{
                flex: 1,
                height: `${Math.max(12, Math.round((val / maxBar) * 100))}%`,
                background: 'var(--kb-accent-on)',
                borderRadius: '4px',
              }}
            />
          ))}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: 'var(--kb-text-caption)', opacity: 0.8 }}>
          Per-day breakdown appears once daily sessions are logged.
        </p>
      )}

      <div
        className="kb-mono"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '8px',
          fontSize: 'var(--kb-text-mono)',
          borderTop: '1px solid rgba(11, 12, 15, 0.2)',
          paddingTop: '10px',
        }}
      >
        <div>
          <span style={{ opacity: 0.7, display: 'block' }}>ink</span>
          <strong>{report.linesInked}</strong>
        </div>
        <div>
          <span style={{ opacity: 0.7, display: 'block' }}>amber</span>
          <strong>{report.linesAmber}</strong>
        </div>
        <div>
          <span style={{ opacity: 0.7, display: 'block' }}>null</span>
          <strong>{report.linesNull ?? 'n/a'}</strong>
        </div>
      </div>
    </section>
  );
}
