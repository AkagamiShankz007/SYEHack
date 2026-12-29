# Kitaab Band — Final Submission Sheet

- **Project name:** Kitaab Band
- **Track:** Read More Books (Sarvam Year-End Hackathon)
- **Team:** Chiranth D Nandi (lead), Akhilesh, Arjun
- **One line:** Close the book. Say it. See what stayed — and what will stay.
- **Repo URL:** https://github.com/AkagamiShankz007/SYEHack
- **Live URL:** `<PASTE RENDER URL AFTER ONE-CLICK DEPLOY>`
- **Video URL:** `<PASTE DEMO VIDEO URL>`

## Paste-ready Description
Readers finish books and keep almost nothing, while generic LLM graders praise answers even when a year or fact is wrong. Kitaab Band brings any text (sample books, paste, file, photo via Document AI), blanks the page after reading, accepts spoken or typed recall, and judges every line with Sarvam Prism (`POST /v2/systemone`). Every kept line carries verbatim source evidence; a deterministic number/quote lock overrides the model on wrong years, extra numbers, or fabricated quotes (including Indic digits and English number words); and deterministic mishearing triage flags near-miss names for reader confirmation without auto-mutating verdicts.

## Sarvam Products Wired
- **Sarvam Prism** (`sarvam-prism`, `POST /v2/systemone`) — live-verified (`20261227_3646f825-30f3-4d4e-852c-ee7a7ed1ffdb`)
- **Bulbul v4 Flash** (`bulbul:v4-flash`, `POST /text-to-speech`) — live-verified (`20261227_d0b352e2-63df-4931-93f0-92ce9b025d02`)
- **Sarvam 105B** (`sarvam-105b`, `POST /v2/chat/completions`) — live-verified (`20261227_0ef0ce63-c68c-4375-895b-b05bc927ee0b`)
- **Token Factory Embeddings** (`embeddinggemma-2`, `POST /v2/embeddings`) — live-verified (`768` dims, `69 ms`)
- **Saaras v4** (`saaras:v4`, `POST /speech-to-text` + realtime WS config)
- **Mayura** (`mayura:v1`, `POST /translate`)
- **Document AI** (`POST /doc-ai/v1/job/parse`)

## Honest Limits
- Reader state (progress, streaks, kept lines) is stored in browser `localStorage` — no database, no accounts, no cross-device sync.
- Free-tier Render hosting sleeps after 15 minutes idle (add an external pinger hitting `/api/health`).
- Hindi and Kannada sample passages are public domain / traditional tales and marked `"not checked by a native reader"`.
- Sample audio/retells are synthetic (Bulbul v4 Flash) and labelled as such.

## Two Human Actions Left
1. Click Render deploy: `https://render.com/deploy?repo=https://github.com/AkagamiShankz007/SYEHack` and set `SARVAM_API_KEY`.
2. Submit the final form following the Sarvam Discord instructions (and send Update #1 from `submission/leaderboard-update.md`).
