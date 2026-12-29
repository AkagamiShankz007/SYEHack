# STATUS — Kitaab Band
Updated: 2026-12-29 16:25 IST · Base: 679b3f6 · Live: PENDING (Render blueprint ready)

| WP | State | Proof command | Last real output |
|----|-------|---------------|------------------|
| W0 | DONE | `render.yaml` + `.dockerignore` + `.env.example` + `/api/health` + `submission/leaderboard-update.md` | `storage:"browser"`, `spendTodayInr`, `commit` reported honestly |
| W1 | DONE | `node --test tests/books.test.ts` | 4 public-domain books (`en`, `en`, `hi`, `kn`) registered with `sha256` line IDs; `FIXTURE_BOOK_ID` fallback removed from `routes/mark.ts` |
| W3 (core) | DONE | `node --test tests/verdict.test.ts` | Indic digits + English number words normalized; lock catches wrong year / extra number / fabricated quote; deterministic mishearing triage (`Fierceheart` ↔ `Fearheart`) |
| W6 (streak) | DONE | `npm run check` | `streakDays` starts at `0`, rolls on IST calendar day, breaks when a day is missed; `hearts` zeroed |
| W9 (pack) | DONE | `submission/feedback.md`, `submission/FINAL.md`, `submission/leaderboard-update.md` | Real request IDs from `evals/results/smoke-2026-12-28.txt` included |
| Gate | DONE | `node scripts/secret-scan.mjs && npm run check` | Secret scan: `0 hits` · Tests: `95/95 pass` · Server `tsc`: `0 errors` · Web build: `1.82s` |

## Waiting on the human
1. Deploy via Render one-click blueprint: `https://render.com/deploy?repo=https://github.com/AkagamiShankz007/SYEHack` and set `SARVAM_API_KEY`.
2. Send Update #1 from `submission/leaderboard-update.md` on the hackathon site.
3. Paste Discord final submission instructions into `submission/DISCORD_INSTRUCTIONS.md`.
4. Confirm team form (Chiranth, Akhilesh, Arjun) and run a quick phone mic check once live.

## Numbers I am allowed to quote
- `evals/results/smoke-2026-12-28.txt`: Prism `prob=0.968` (`664ms`, `req=20261227_3646f825-30f3-4d4e-852c-ee7a7ed1ffdb`, `₹0.00069`), Bulbul `18808 bytes` (`357ms`, `req=20261227_d0b352e2-63df-4931-93f0-92ce9b025d02`, `₹0.03000`), 105B `9 ideas` (`1115ms`, `req=20261227_0ef0ce63-c68c-4375-895b-b05bc927ee0b`, `₹0.01282`), Embeddings `768 dims` (`69ms`, `₹0.00004`).
- `npm run check`: `95/95` tests passing, `0` TS errors, `web/dist` built in `1.82s`.
