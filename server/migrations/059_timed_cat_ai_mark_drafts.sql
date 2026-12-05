CREATE TABLE timed_cat_ai_mark_drafts (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL REFERENCES timed_class_assessments(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL REFERENCES timed_class_attempts(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_sha256 TEXT NOT NULL,
  draft_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'applied', 'dismissed')),
  approved_question_indexes_json TEXT NOT NULL DEFAULT '[]',
  decision_note TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);

CREATE INDEX idx_timed_cat_ai_mark_drafts_attempt
  ON timed_cat_ai_mark_drafts(attempt_id, created_at DESC);
