# Kitaab Band — Submission Answers

- **Project name:** Kitaab Band
- **Track:** Read More Books (Sarvam Year-End Hackathon)
- **One line:** Close the book. Say it. See what stayed.
- **The problem:** Readers finish books and retain almost nothing, while generic LLM graders say "good job" even when a year or key fact is wrong.
- **What it does:** Brings any text (paste, file, photo, URL, Kindle clippings), blanks the page after reading, accepts spoken or typed recall, marks each line with Sarvam Prism + a verbatim evidence quote, and catches wrong numbers/quotes with a deterministic lock the model cannot override.
- **Sarvam products used:** Sarvam Prism (`/v2/systemone`), Saaras v4 (`/speech-to-text` + realtime WS), Bulbul v4 Flash (`/text-to-speech`), Sarvam 105B (`/v2/chat/completions`), Mayura (`/translate`), Document AI (`/doc-ai/v1/job/parse`), Token Factory Embeddings (`/v2/embeddings`), Dictate (`/v2/dictate`).
- **What is technically interesting:** Single-call per-line `noul` Prism grading combined with a deterministic number/quote lock, verbatim substring evidence rule, dual-pass arbitration harness, acoustic-weighted FSRS-7 scheduling, and a live "Try to fool the judge" mode.
- **Repo URL:** https://github.com/AkagamiShankz007/SYEHack
