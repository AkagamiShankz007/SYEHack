# Frozen Contracts (F1)

Owner: **Chiranth** (Pod 1 — Marking, Memory & Depth)

- `index.ts` — shared TypeScript interfaces consumed by all three pods (`LineState`, `BookLine`, `MarkRequest`, `MarkResult`, `HintRequest`, `HintResult`, `HabitState`, `SessionEvent`).
- `schema.sql` — canonical PostgreSQL schema (`books`, `lines`, `marks`, `fsrs_state`, `claims`, `sessions`).

## Frozen decisions

- Prism thresholds:
  - `amber`: `0.750`
  - `ink`: `0.850` (requires verbatim quoted-sentence evidence from the book)
  - `quoteLock`: `0.900`
  - `finish`: `0.900`
  - `floor`: `0.500`
- Stall → hint trigger: `5000 ms`
- Max lines per `/api/mark` call: `50`
- Concurrency cap on `/api/mark`: `<= 3` in flight, demo-lane priority.

Changes to any file in this directory require a same-day ack from all three pods.
