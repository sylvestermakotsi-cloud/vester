ALTER TABLE classroom_participants
  ADD COLUMN conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL;

CREATE TABLE ai_classroom_sessions (
  id TEXT PRIMARY KEY,
  classroom_id TEXT NOT NULL UNIQUE REFERENCES virtual_classroom_sessions(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES institution_classes(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 15 AND 120),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'live', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_ai_classroom_sessions_schedule
  ON ai_classroom_sessions(starts_at, status);
CREATE INDEX idx_ai_classroom_sessions_class
  ON ai_classroom_sessions(class_id, starts_at, status);
