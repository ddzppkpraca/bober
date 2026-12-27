CREATE TABLE IF NOT EXISTS moderator_sessions (
  id BIGSERIAL PRIMARY KEY,
  session_token_hash TEXT NOT NULL UNIQUE,
  discord_user_id TEXT NOT NULL,
  discord_username TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS moderator_sessions_user_idx ON moderator_sessions(discord_user_id);
CREATE TABLE IF NOT EXISTS moderator_notes (
  id BIGSERIAL PRIMARY KEY,
  session_id BIGINT NOT NULL REFERENCES moderator_sessions(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  discord_username TEXT NOT NULL,
  note TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS moderator_notes_created_idx ON moderator_notes(created_at DESC);
CREATE TABLE IF NOT EXISTS host_metrics (
  id BIGSERIAL PRIMARY KEY,
  cpu_percent NUMERIC(5,2) NOT NULL,
  memory_percent NUMERIC(5,2) NOT NULL,
  memory_used_mb BIGINT,
  memory_total_mb BIGINT,
  host_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS host_metrics_created_idx ON host_metrics(created_at DESC);

-- Forward-compatible additions for installations that already have the base tables.
ALTER TABLE moderator_sessions ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
ALTER TABLE moderator_sessions ADD COLUMN IF NOT EXISTS note_saved_at TIMESTAMPTZ;
