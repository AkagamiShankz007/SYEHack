# Kitaab Band (Iteration 1)

> **Read a little, close the book, tell it back.**  
> Web app · 4 engineers · 5 days · Prices checked 25 December 2026

Kitaab Band is a voice-first active recall reading companion powered by Sarvam AI APIs. You read or listen to a short 200–300 word module, close the book, and retell it aloud in your own words (including code-mixed speech). The app transcribes your retelling live, scores which key ideas you recalled, reveals matched lines, runs a quick three-card quiz, and schedules your next review using spaced repetition.

---

## Architecture

The application is split into three layers: a **React** browser client, a **Node 24** HTTP + WebSocket server backed by **Postgres**, and **Sarvam APIs** (called exclusively from the server so `SARVAM_API_KEY` is never exposed to the browser).

| Browser (React) | Our Server (Node) | Sarvam APIs / Storage |
| --- | --- | --- |
| **Returning page + mic** (`live retelling`) | `/ws/recall` (`stream, score, reveal`) | **Saaras v4 + Sarvam Prism** (`transcribe, judge ideas`) |
| **Summary + flashcards** (`per module`) | `/api/generate` (`ideas, summary, quiz`) | **Sarvam 105B** (`text generation`) |
| **Audio player** (`chosen language`) | `/api/audio` (`translate, speak, cache`) | **Mayura + Bulbul v4 Flash** (`translate, then speak`) |
| **Paste / page photo** (`your own text`) | `/api/ingest` (`clean, split into modules`) | **Document AI Parse** (`page OCR`) |
| **Streaks + rewards** (`anonymous device ID`) | `/api/progress` (`streak rules, FSRS dates`) | **Postgres** (`server storage`) |

```mermaid
flowchart LR
  subgraph Browser["Browser (React)"]
    B1["Returning page + mic<br/>live retelling"]
    B2["Summary + flashcards<br/>per module"]
    B3["Audio player<br/>chosen language"]
    B4["Paste / page photo<br/>your own text"]
    B5["Streaks + rewards<br/>anonymous device ID"]
  end

  subgraph Server["Our server (Node 24)"]
    S1["/ws/recall<br/>stream, score, reveal"]
    S2["/api/generate<br/>ideas, summary, quiz"]
    S3["/api/audio<br/>translate, speak, cache"]
    S4["/api/ingest<br/>clean, split into modules"]
    S5["/api/progress<br/>streak rules, FSRS dates"]
    DB[("Postgres<br/>server storage")]
  end

  subgraph Sarvam["Sarvam APIs"]
    A1["Saaras v4 + Prism<br/>transcribe, judge ideas"]
    A2["Sarvam 105B<br/>text generation"]
    A3["Mayura + Bulbul v4 Flash<br/>translate, then speak"]
    A4["Document AI Parse<br/>page OCR"]
  end

  B1 --> S1 --> A1
  B2 --> S2 --> A2
  B3 --> S3 --> A3
  B4 --> S4 --> A4
  B5 --> S5 --> DB
  S2 --> DB
  S3 --> DB
  S4 --> DB
```

---

## Models and Where They Go

| Model | Job | List price (excl. GST) |
| --- | --- | --- |
| **Saaras v4** | Live speech to text, code-mixed | Check dashboard |
| **Sarvam Prism** | Was each idea recalled? Also spoken quiz answers | ₹4 per 1M input tokens |
| **Sarvam 105B** | 8–15 ideas, summary, quiz; once per module, saved | ₹10 in / ₹25 out per 1M (introductory, ends with 2026) |
| **Bulbul v4 Flash** | Audiobook and recap | ₹2 per 1,000 characters |
| **Mayura** | Translation and fallback marking | See pricing page |
| **Document AI Parse** | Page photo OCR | ₹0.50 per page |

---

## Core Workflow

1. **Open a passage, paste, or photograph** — uploaded page photos go through **Document AI Parse** for OCR.
2. **Split into 200–300 word modules** — **Sarvam 105B** extracts 8–15 key ideas, a summary, and a 3-card quiz once per module and persists them in Postgres.
3. **Read or listen** — **Bulbul v4 Flash** generates audio (with **Mayura** translation when listening in another language), cached per `(module_id, language)`.
4. **Close the book and retell it** — **Saaras v4** streams live speech-to-text over `/ws/recall`.
5. **Score each idea** — **Sarvam Prism** evaluates whether each idea was recalled; recalled lines are revealed on screen.
   - *Missed lines loop*: if lines are missed, the reader can retry retelling (back to step 4).
6. **Three-card quiz** — graded by plain code (or Prism for spoken quiz answers).
7. **Count the day complete** — updates streak + reward state.
8. **Schedule the next review** — tomorrow, within 7 days, then **`ts-fsrs`**.
   - *Review when due loop*: returns the reader to step 4 when a module comes due.

---

## Streak & Spaced Repetition Rules

- **Streak rule**: A day counts **only when a module is retold or quizzed**, not on login. **One rest day a week covers a miss.**
  - *Example*: Done Monday and Tuesday, missed Wednesday, done Thursday → the streak reads **3**.
- **Review scheduling (`ts-fsrs`)**:
  - The first two returns use a fixed rule (**tomorrow**, then **within 7 days**).
  - Subsequent reviews are scheduled via **`ts-fsrs`** with zero AI cost.

---

## Tech Stack & Tradeoffs

| Layer | Choice | Tradeoff |
| --- | --- | --- |
| **Frontend** | React, Vite, TypeScript | Web only, but zero install for judges |
| **Backend** | Node 24, HTTP + `ws` | Needs an always-on host |
| **Database** | Postgres | More setup than SQLite, safer under concurrent writes |
| **Review dates** | `ts-fsrs` | No AI cost; first two returns are a fixed rule |
| **Identity** | Random ID in browser (`localStorage`) | No login wall; clearing storage loses the streak |

---

## File Structure

```text
kitaab-band/
├── .env.example                 # SARVAM_API_KEY (server only), PORT, DATABASE_URL, Vite URLs
├── .gitignore
├── package.json                 # Root helper scripts
├── README.md
├── web/                         # React + Vite + TypeScript client
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── pages/
│       │   ├── Home.tsx         # Landing, sample mode, paste/photo entry
│       │   ├── Read.tsx         # Passage reader + audio player
│       │   ├── Recall.tsx       # Close-the-book live retelling + reveal states
│       │   └── Review.tsx       # Summary, 3-card quiz, scheduled reviews
│       ├── components/
│       │   ├── ReturningPage.tsx
│       │   ├── ModulePicker.tsx
│       │   ├── MicButton.tsx
│       │   ├── Flashcards.tsx
│       │   ├── AudioPlayer.tsx
│       │   └── StreakBar.tsx
│       └── lib/
│           ├── api.ts           # Typed HTTP client for /api/*
│           ├── ws.ts            # WebSocket client for /ws/recall
│           └── deviceId.ts      # Anonymous browser device ID in localStorage
├── server/                      # Node 24 HTTP + ws server
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts             # HTTP router + WebSocketServer (/ws/recall)
│       ├── routes/
│       │   ├── ingest.ts        # POST /api/ingest (clean text / OCR -> modules)
│       │   ├── generate.ts      # POST /api/generate (105B ideas, summary, quiz)
│       │   ├── audio.ts         # POST /api/audio (Mayura + Bulbul v4 Flash + cache)
│       │   └── progress.ts      # GET/POST /api/progress (streaks + FSRS)
│       ├── ws/
│       │   └── recall.ts        # /ws/recall (Saaras v4 stream -> Prism batch score -> reveal)
│       ├── sarvam/
│       │   ├── client.ts        # Shared Sarvam API config & key loader
│       │   ├── stt.ts           # Saaras v4 streaming STT
│       │   ├── prism.ts         # Sarvam Prism idea & spoken-quiz scoring
│       │   ├── llm.ts           # Sarvam 105B module artifact generation
│       │   ├── tts.ts           # Bulbul v4 Flash speech synthesis
│       │   ├── translate.ts     # Mayura translation & fallback marking
│       │   └── docai.ts         # Document AI Parse page OCR
│       ├── core/
│       │   ├── chunk.ts         # 200–300 word module splitter
│       │   ├── verifyQuotes.ts  # Ground extracted ideas/quotes to source text
│       │   ├── streak.ts        # Streak calculation with 1 rest day/week
│       │   └── schedule.ts      # Fixed first-two returns + ts-fsrs
│       └── db/
│           ├── schema.sql       # Postgres tables (passages, modules, audio_cache, progress, activity)
│           └── queries.ts       # Postgres pool & queries
├── content/
│   └── cabuliwallah.json        # Sample passage (Rabindranath Tagore)
└── bench/
    ├── retellings/              # Recorded/sample retellings for evaluation
    └── run.ts                   # Prism scoring & latency benchmark runner
```

---

## Five-Day Plan (4 Engineers)

| Day | A: Voice | B: AI | C: Frontend | D: Backend |
| --- | --- | --- | --- | --- |
| **1** | Mic to Saaras | Tagore ideas | Returning page | Server, schema |
| **2** | WebSocket loop | Prism scoring | Reveal states | Sessions, limits |
| **3** | Hindi, Kannada | Summary, quiz | Review, flashcards | Streaks |
| **4** | Audiobook | Benchmark | Modules, sample mode | Paste and OCR |
| **5** | Fix | Deploy | Rehearse | No new features |

> **Day 2 Gate**: One English retelling brings lines back end to end. If it slips, drop audiobooks and photo upload first.

---

## Check Before Building (Cost & Rate-Limit Guardrails)

- **Audio caching is mandatory**: A 3,000-word chunk is ~16,000 characters, which costs ~₹32 of Bulbul v4 Flash audio per language.
  - **Cached**: 50 listeners cost **₹32** total.
  - **Uncached**: 50 listeners cost **₹1,600**.
  - Always persist generated audio in `audio_cache` keyed by `(module_id, language)`.
- **Prism rate limits**:
  - 10 concurrent readers scored every 3 seconds = **200 requests/minute**, which exceeds pay-as-you-go model limits of **50–60 RPM**.
  - **Mitigation**: Batch-score **every 10 seconds** with **all module ideas in one request** → 10 readers = **60 requests/minute**.
  - Confirm Prism's exact RPM limit before load testing; **limits are per account, not per API key**.

---

## Getting Started

### 1. Prerequisites
- **Node.js 24+**
- **PostgreSQL**
- A **Sarvam AI API key**

### 2. Configure Environment
```bash
cp .env.example .env
```
Set `SARVAM_API_KEY` and `DATABASE_URL` in `.env`. Never expose `SARVAM_API_KEY` to the frontend.

### 3. Initialize Database
Run `server/src/db/schema.sql` against your Postgres database:
```bash
psql "$DATABASE_URL" -f server/src/db/schema.sql
```

### 4. Install & Run
```bash
# Install dependencies
npm --prefix web install
npm --prefix server install

# Start backend (http://localhost:3001 & ws://localhost:3001/ws/recall)
npm run dev:server

# Start frontend (http://localhost:5173)
npm run dev:web
```

---

## Pod 1 Day 1 Status (Chiranth — F1 · F2 · F13)

- **F1 (Contracts & Schema):** Canonical SQL schema published in `packages/contracts/schema.sql` (`books`, `lines`, `marks`, `fsrs_state`, `claims`, `sessions`) alongside the frozen TypeScript types in `packages/contracts/index.ts`.
- **F13 (Thresholds & Evidence):** Frozen Prism thresholds (`0.500 / 0.750 / 0.850 / 0.900`) in `server/src/core/thresholds.ts` and verbatim quoted-sentence evidence extraction in `server/src/core/evidence.ts`. Marks never promote to `ink` without an exact quote from the source line.
- **F2 (Marking Engine & UI):** `POST /api/mark` wired through `MarkPriorityQueue` (≤ 3 in flight, demo-lane priority via `x-lane: demo`) with deterministic fallback when `SARVAM_API_KEY` is unset or upstream fails. `<MarkBadge>` and `<EvidenceChip>` live under `web/src/components/marking/` and are mounted in `web/src/components/ReturningPage.tsx`.
- **Tests:** Run `npm test` (27/27 passing).

---

## Final Status (All 3 Pods + Dark-First Mobile UI)

- **Marking, Memory & Depth (Pod 1 — Chiranth):** F1–F4, F13–F15, F17, F19, F21–F26, F28, F43 + `bench/report.json` + `GET /api/benchmark` + `POST /api/preread` (F20).
- **Capture, Session & Sound (Pod 2 — Akhilesh):** F6–F12, F16, F18, F27, F29, F38, F40, F45, F48, F51, F52 + `bench/load-report.json`.
- **Habit, Story & Proof (Pod 3 — Arjun):** F5, F30–F34, F39, F44, F49 + Proof Wall, Share Compare, Habit Home, Episodes.
- **UI:** Dark-first mobile-first PWA (`#0b0c0f` canvas, `#c6ff3d` accent, Plus Jakarta Sans / Literata / IBM Plex Mono) with 5 bottom tabs (`Home`, `Reader`, `Returning`, `Habit`, `Progress`) and a Menu sheet (`Episodes`, `Share`, `Proof Wall`, `Settings`, `Ops`, `Benchmark`).
- **Verify:**
  - `npm test` — 77/77 passing
  - `npm run build:web` — clean TypeScript + Vite production build
