import { FIXTURE_BOOK_ID, FIXTURE_LINES, FIXTURE_MARKS } from '../../../packages/fixtures/index.ts';
import { Card, HonestState } from './kit/index.tsx';
import { EvidenceChip, MarkBadge, OverrulePanel } from './marking/index.ts';

/**
 * Returning-page slot mounting Chiranth's <MarkBadge> (F2) and <EvidenceChip> (F13).
 * Akhilesh's returning-page canvas/state engine consumes these widgets directly.
 */
export function ReturningPage() {
  const previewMarks = FIXTURE_MARKS.slice(0, 20);
  const lineById = new Map(FIXTURE_LINES.map((line) => [line.id, line]));

  return (
    <Card title="Returning page, marking slot">
      <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
        Probabilities and verbatim quoted sentences from the book (thresholds: 0.750 amber / 0.850 ink / 0.900 finish).
      </p>

      {previewMarks.length === 0 ? (
        <HonestState status="empty" message="No marks recorded yet. Read a passage and speak to evaluate." />
      ) : (
        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--kb-space-3)',
          }}
        >
          {previewMarks.map((mark) => {
            const line = lineById.get(mark.lineId);
            return (
              <li
                key={mark.lineId}
                style={{
                  borderTop: '1px solid var(--kb-border)',
                  paddingTop: 'var(--kb-space-2)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 'var(--kb-space-2)',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-faint)' }}>
                    Line {line?.ordinal ?? 'n/a'}
                  </span>
                  <MarkBadge label={mark.label} prob={mark.prob} latencyMs={mark.latencyMs} />
                </div>
                <EvidenceChip evidence={mark.evidence} label={mark.label} prob={mark.prob} />
                <OverrulePanel
                  bookId={FIXTURE_BOOK_ID}
                  lineId={mark.lineId}
                  originalProb={mark.prob}
                  originalLabel={mark.label}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
