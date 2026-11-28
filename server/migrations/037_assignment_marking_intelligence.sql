CREATE TABLE assignment_rubrics (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  criteria_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE assignment_ai_mark_drafts (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rubric_id TEXT REFERENCES assignment_rubrics(id) ON DELETE SET NULL,
  generated_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submission_sha256 TEXT NOT NULL,
  rubric_sha256 TEXT NOT NULL,
  draft_json TEXT NOT NULL,
  suggested_score REAL NOT NULL CHECK(suggested_score >= 0),
  confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'applied', 'dismissed')),
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  final_score REAL CHECK(final_score IS NULL OR final_score >= 0),
  final_feedback TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_assignment_ai_mark_drafts_submission
  ON assignment_ai_mark_drafts(assignment_id, student_user_id, created_at DESC);
