import { Card } from './kit/index.tsx';

export interface WeeklyReportView {
  windowDays: number;
  booksStored: number;
  sessionsTracked: number;
  linesInked: number;
  linesAmber: number;
  retentionRatio: number;
  avgHesit: number | null;
}

/**
 * F38 — Weekly retention report card component (mounted on Arjun's Progress screen).
 */
export function WeeklyReportCard({ report }: { report: WeeklyReportView }) {
  return (
    <Card title={`Weekly retention report (${report.windowDays}d)`}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
          gap: '0.5rem',
          fontSize: 'var(--kb-text-sm)',
        }}
      >
        <div>Books: <strong>{report.booksStored}</strong></div>
        <div>Sessions: <strong>{report.sessionsTracked}</strong></div>
        <div>Inked: <strong>{report.linesInked}</strong></div>
        <div>Amber: <strong>{report.linesAmber}</strong></div>
        <div>Retention: <strong>{Math.round(report.retentionRatio * 100)}%</strong></div>
        <div>Avg hesit: <strong>{report.avgHesit !== null ? report.avgHesit.toFixed(2) : '—'}</strong></div>
      </div>
    </Card>
  );
}
