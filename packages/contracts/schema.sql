-- Kitaab Band — Frozen Canonical Schema (F1)
-- Owner: Chiranth (Pod 1 — Marking, Memory & Depth)
-- Core tables: books / lines / marks / fsrs_state / claims / sessions
-- Do not alter field names without same-day ack from all three pods.

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT,
  source TEXT NOT NULL, -- 'paste' | 'file' | 'url' | 'kindle' | 'curated' | 'camera' | 'live'
  format TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'hi', 'kn', 'ta', 'te', 'bn', 'mr')),
  content_hash TEXT NOT NULL,
  byte_length INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_books_content_hash ON books (content_hash);

CREATE TABLE IF NOT EXISTS lines (
  id TEXT PRIMARY KEY, -- stable: sha256(bookId + ordinal + text)
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  ordinal INT NOT NULL,
  chapter TEXT NOT NULL,
  text TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'hi', 'kn', 'ta', 'te', 'bn', 'mr')),
  UNIQUE (book_id, ordinal)
);

CREATE INDEX IF NOT EXISTS idx_lines_book_id ON lines (book_id);

CREATE TABLE IF NOT EXISTS marks (
  id BIGSERIAL PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  line_id TEXT NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  session_id TEXT,
  prob DOUBLE PRECISION NOT NULL CHECK (prob >= 0.0 AND prob <= 1.0),
  label TEXT NOT NULL CHECK (label IN ('ink', 'amber', 'null')),
  evidence TEXT, -- exact quoted sentence from the book
  state TEXT NOT NULL CHECK (state IN ('unread', 'read', 'blank', 'spoken', 'inked', 'amber')),
  answer TEXT NOT NULL,
  hesit DOUBLE PRECISION CHECK (hesit IS NULL OR (hesit >= 0.0 AND hesit <= 1.0)),
  latency_ms INT NOT NULL CHECK (latency_ms >= 0),
  model_mode TEXT NOT NULL DEFAULT 'prism', -- 'prism' | 'deterministic-fallback'
  overruled_by_reader BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marks_book_line ON marks (book_id, line_id);
CREATE INDEX IF NOT EXISTS idx_marks_session_id ON marks (session_id);

CREATE TABLE IF NOT EXISTS fsrs_state (
  device_id TEXT NOT NULL,
  line_id TEXT NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  stability DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  difficulty DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  reps INT NOT NULL DEFAULT 0,
  lapses INT NOT NULL DEFAULT 0,
  hesit_factor DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (hesit_factor >= 0.55 AND hesit_factor <= 1.0),
  due_at TIMESTAMPTZ NOT NULL,
  last_reviewed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, line_id)
);

CREATE INDEX IF NOT EXISTS idx_fsrs_due ON fsrs_state (device_id, due_at);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter TEXT NOT NULL,
  line_id TEXT REFERENCES lines(id) ON DELETE SET NULL,
  claim_text TEXT NOT NULL,
  evidence_quote TEXT,
  contradicts_claim_id TEXT REFERENCES claims(id) ON DELETE SET NULL,
  confidence DOUBLE PRECISION CHECK (confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_claims_book_id ON claims (book_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL DEFAULT 'anonymous',
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  events JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sessions_device_book ON sessions (device_id, book_id);
