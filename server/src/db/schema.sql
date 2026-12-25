-- Kitaab Band Postgres schema

CREATE TABLE IF NOT EXISTS passages (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL, -- 'sample' | 'paste' | 'photo'
  raw_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS modules (
  id TEXT PRIMARY KEY,
  passage_id TEXT NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
  module_index INT NOT NULL,
  body TEXT NOT NULL,
  ideas JSONB,
  summary TEXT,
  quiz JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audio_cache (
  module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  translated_text TEXT,
  audio_bytes BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (module_id, language)
);

CREATE TABLE IF NOT EXISTS device_progress (
  device_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  review_count INT NOT NULL DEFAULT 0,
  fsrs_state JSONB,
  next_review_at TIMESTAMPTZ,
  last_completed_at TIMESTAMPTZ,
  PRIMARY KEY (device_id, module_id)
);

CREATE TABLE IF NOT EXISTS activity_log (
  device_id TEXT NOT NULL,
  activity_date DATE NOT NULL,
  PRIMARY KEY (device_id, activity_date)
);

-- Canonical Pod 1 contract tables live in packages/contracts/schema.sql:
-- books, lines, marks, fsrs_state, claims, sessions.
-- Keep server migrations aligned with packages/contracts/schema.sql.
