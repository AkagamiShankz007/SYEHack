# Kitaab Band — Sarvam API Feedback Dossier

Reproducible findings encountered while integrating and verifying Sarvam APIs on `2026-12-27` – `2026-12-29` (live smoke artifact: `evals/results/smoke-2026-12-28.txt`).

## 1. Prism `/v2/systemone` response & live latency
- **Request:** `POST https://api.sarvam.ai/v2/systemone` with `model: "sarvam-prism"`, `state` object, and per-line `noul` questions (`L0..Ln`).
- **Actual:** Live call returned `prob: 0.968` in `664 ms`, `request_id: 20261227_3646f825-30f3-4d4e-852c-ee7a7ed1ffdb`, estimated cost `₹0.00069`.
- **Feedback:** Single-request multi-question `noul` works reliably and cheaply. Having a documented note in the quickstart clarifying that `/v1/prism/mark` does not exist and that unknown question keys return `422` would help hackathon builders avoid wasted cycles.

## 2. Token Factory Embeddings (`embeddinggemma-2`) missing `request_id` in response body
- **Request:** `POST https://api.sarvam.ai/v2/embeddings` with `model: "embeddinggemma-2"` and prefixed input strings.
- **Expected:** A `request_id` field matching other Sarvam endpoints (`/v2/systemone`, `/v2/chat/completions`, `/text-to-speech`).
- **Actual:** Returned 768-dimensional vectors cleanly in `69 ms` (`₹0.00004`), but `data.request_id` was `undefined` in the JSON body (recorded in `evals/results/smoke-2026-12-28.txt`).
- **Why it matters:** Makes per-call request tracing and support tickets harder when auditing multi-product pipelines.

## 3. Bulbul v4 Flash persona IDs & `language_code` parameter name
- **Request:** `POST https://api.sarvam.ai/text-to-speech` with `model: "bulbul:v4-flash"`, `language_code: "en-IN"`, `speaker: "shubh_en_narration"`, `output_audio_codec: "mp3"`.
- **Actual:** Returned `18808` bytes of MP3 audio in `357 ms`, `request_id: 20261227_d0b352e2-63df-4931-93f0-92ce9b025d02`, estimated cost `₹0.03000`.
- **Feedback:** Older snippets use `target_language_code` and short v3 names like `ananya` / `shubh`, which v4-flash rejects with `400`. Including a minimal v4-flash persona lookup table directly in the REST reference prevents immediate `400` errors.

## 4. Sarvam 105B structured output requires `reasoning_effort: "none"`
- **Request:** `POST https://api.sarvam.ai/v2/chat/completions` with `model: "sarvam-105b"`, `reasoning_effort: "none"`.
- **Actual:** Returned 9 structured ideas in `1115 ms`, `request_id: 20261227_0ef0ce63-c68c-4375-895b-b05bc927ee0b`, estimated cost `₹0.01282`.
- **Why it matters:** With default thinking enabled, short `max_tokens` budgets can be exhausted by reasoning tokens and return `content: null`. Highlighting `reasoning_effort: "none"` on structured-output examples saves debugging time.

## 5. Saaras v4 Realtime WebSocket auth & `verbatim` vs `transcribe` mode
- **Request:** `wss://api.sarvam.ai/speech-to-text-realtime/ws?model=saaras:v4&...`
- **Actual / Finding:** Node's built-in `WebSocket` cannot attach the `api-subscription-key` handshake header, requiring the `ws` package on the server proxy. Passing `language_code=unknown` fails realtime validation (requires `auto` or a BCP-47 code). Using `mode=verbatim` spells spoken numbers as words, which breaks downstream numeric verification; `mode=transcribe` keeps digits normalized.
- **Why it matters:** Critical for voice-first fact checking and numeric verification apps.
