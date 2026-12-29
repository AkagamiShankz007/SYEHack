<p align="center">
  <img src="landing/logo.png" alt="Kitaab Band logo" width="140" />
</p>

# Kitaab Band

A book that listens while you speak, marks you live, argues with you, predicts what you will forget word by word, and calls you back to prove it.

- **Track:** Read More Books (Sarvam Year-End Hackathon)
- **Repo:** https://github.com/AkagamiShankz007/SYEHack
- **One-click deploy:** https://render.com/deploy?repo=https://github.com/AkagamiShankz007/SYEHack

## Try it in 60 seconds
1. Open **Today** or **Books** and pick a public-domain sample (`Early Railways in India`, `The Lion and the Rabbit`, `Poos ki Raat`, or `Punyakoti`).
2. Read the section on **Reader**, or tap **Listen** for Bulbul v4 Flash read-aloud.
3. Open **Tell**, tap **Start speaking** (Saaras v4) or type what you remember, and watch lines resolve live, a wrong year like `1854` instead of `1853` locks immediately with both numbers.
4. Open **Play** to catch a factual lie generated from the section, check your word-level **Prediction**, and run **Round 2** on the lines you missed.

## Showpieces
- **Live ink (`Tell`)**: Saaras v4 streaming/REST + Sarvam Prism (`POST /v2/systemone`) per-line verdicts with monotonic live updates and verbatim source evidence.
- **Number & quote lock**: Normalizes Indic digits (`०-९`, `೦-೯`) and English number words; overrides the model when a year, number, or quoted phrase drifts.
- **The book lies (`Play`)**: Sarvam 105B generates a 3–4 sentence summary with one factual error (validated by `validateLie`, deterministic template fallback), spoken by Bulbul v4 Flash, checked by Prism.
- **Word-level forgetting forecast**: Pure FSRS-4.5 model (`server/src/core/forecast.ts`) flagging which numbers and names go first at day 7 and day 30.
- **Mishearing triage**: Deterministic near-miss detector (`server/src/core/mishearing.ts`) asking before changing a verdict when an Indian name is misheard.
- **Proof by re-ask**: Round 2 tests only missed/locked lines and compares Round 1 vs Round 2 side by side.

## Sarvam products in the loop
| Product | Model | Endpoint | Role | Smoke evidence |
|---|---|---|---|---|
| Sarvam Prism | `sarvam-prism` | `POST /v2/systemone` | Per-line recall judging & lie verification | `evals/results/smoke-2026-12-28.txt` (`req=20261227_3646f825-30f3-4d4e-852c-ee7a7ed1ffdb`, `664 ms`) |
| Bulbul v4 Flash | `bulbul:v4-flash` | `POST /text-to-speech` | Section read-aloud & narrator voice | `evals/results/smoke-2026-12-28.txt` (`req=20261227_d0b352e2-63df-4931-93f0-92ce9b025d02`, `357 ms`) |
| Sarvam 105B | `sarvam-105b` | `POST /v2/chat/completions` | One-error lie generation & artifacts | `evals/results/smoke-2026-12-28.txt` (`req=20261227_0ef0ce63-c68c-4375-895b-b05bc927ee0b`, `1115 ms`) |
| Token Factory Embeddings | `embeddinggemma-2` | `POST /v2/embeddings` | Span similarity vectors (`768` dims) | `evals/results/smoke-2026-12-28.txt` (`69 ms`) |
| Saaras v4 | `saaras:v4` | `WSS /speech-to-text-realtime/ws`, `POST /speech-to-text` | Live speech-to-text with word timings | `server/src/sarvam/stt.ts`, `server/src/ws/recall.ts` |
| Mayura | `mayura:v1` | `POST /translate` | Translation adapter | `server/src/sarvam/translate.ts` |
| Document AI | `sarvam-vision-v1` | `POST /doc-ai/v1/job/parse` | Page photo / PDF intake | `server/src/sarvam/docai.ts` |

## Run it
```bash
node -v                                     # Node 24.x (or Node 22 with --experimental-strip-types)
npm run check                               # tests + server tsc + web vite build
node scripts/secret-scan.mjs                # verify zero leaked keys
PORT=8080 node server/src/index.ts          # single-origin server serving web/dist
```

Render free-tier instances sleep after 15 minutes idle; add a 10-minute external health check pinging `/api/health`.

## Repo map
- `server/src/`: HTTP + WebSocket server, Sarvam adapters (`sarvam/`), core engines (`marking.ts`, `numberLock.ts`, `mishearing.ts`, `forecast.ts`, `lie.ts`, `sampleBooks.ts`), routes.
- `web/src/`: 6-tab mobile-first React UI (`Today`, `Reader`, `Tell`, `Play`, `Books`, `Me`).
- `content/books/`: Public-domain samples (`SOURCES.md` credits every source).
- `tests/`: Automated unit & HTTP/WS tests.
- `submission/`: `answers.md`, `feedback.md`, `leaderboard-update.md`, `social-posts.md`, `demo-script.md`, `FINAL.md`.
- `evals/results/`: Live smoke & evaluation artifacts.

## Good to know
- Your progress stays in this browser (`localStorage`).
- The sample books are public-domain texts.
- The narrator voices are AI voices.
