# STATUS — Kitaab Band
Updated: 2026-12-28T00:20+05:30 · Branch: `main` · Secret scan: `0 hits`

| Phase | State | Proof command | Last real output |
|-------|-------|---------------|------------------|
| P0-1 Green tree & live smoke | DONE | `npm run check` | `87/87 pass`, `tsc` 0 errors, `vite build` 1.90s |
| Live Sarvam smoke | DONE | `scripts/sarvam-smoke.ts` | Prism `0.968` (664ms), Bulbul `18808`B (357ms), 105B `9` ideas (1115ms), Embeddings `768`d (69ms) |
| P0-2 Recall + Try page | DONE | `web/src/pages/Try.tsx` | 6 live traps + custom trap runner wired to `/api/mark` |
| P0-3 Hygiene & fixes | DONE | `replay.ts`, `streak.ts`, `mark.ts` | TS5097/TS2322 fixed, real IST streak + 1 rest day, `x-lane` removed, `cabuliwallah.json` deleted |
| P0-4 Public-domain samples | DONE | `content/books/*.json` | Panchatantra fable + Indian Railways (1853–1871) dates + `SOURCES.md` |
| P1-1..P1-10 Sarvam adapters | DONE | `server/src/sarvam/*.ts` | Prism, Bulbul, Saaras, 105B, Mayura, Dictate, Embeddings, DocAI, Odia router |
| P1-12 CI & headers | DONE | `.github/workflows/ci.yml` | Node 24 CI + `X-Content-Type-Options: nosniff` + `Referrer-Policy` |
| P0-7 Submission pack | DONE | `submission/*.md` | `answers.md`, `demo-script.md`, `social-posts.md` |

## Real live request IDs (from `evals/results/smoke-2026-12-28.txt`)
- Prism (`sarvam-prism`): `20261227_3646f825-30f3-4d4e-852c-ee7a7ed1ffdb` (`664ms`, `₹0.00069`)
- Bulbul v4 Flash (`bulbul:v4-flash`): `20261227_d0b352e2-63df-4931-93f0-92ce9b025d02` (`357ms`, `₹0.03000`)
- Sarvam 105B (`sarvam-105b`): `20261227_0ef0ce63-c68c-4375-895b-b05bc927ee0b` (`1115ms`, `₹0.01282`)
- Token Factory Embeddings (`embeddinggemma-2`): `768` dims (`69ms`, `₹0.00004`)

## Cuts / remaining manual items
- Cloud deploy (`Fly.io` / `Render` / `Railway`) — `Dockerfile` ready; needs human account token.
- Recorded ≤60s demo video — `submission/demo-script.md` ready for screen recording.
- `node:sqlite` migration deferred to preserve Node 22.18 compatibility cleanly.
