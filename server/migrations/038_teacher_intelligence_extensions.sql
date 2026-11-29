CREATE TABLE teacher_class_curricula (
  class_id TEXT PRIMARY KEY REFERENCES institution_classes(id) ON DELETE CASCADE,
  curriculum_id TEXT NOT NULL REFERENCES curricula(id) ON DELETE RESTRICT,
  assigned_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE assignment_submission_ocr (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES learning_assets(id) ON DELETE CASCADE,
  source_sha256 TEXT NOT NULL,
  pages_json TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'dismissed')),
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(assignment_id, student_user_id, asset_id, source_sha256),
  CHECK(status != 'reviewed' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE INDEX idx_assignment_submission_ocr_lookup
  ON assignment_submission_ocr(assignment_id, student_user_id, created_at DESC);

ALTER TABLE assignment_ai_mark_drafts
  ADD COLUMN source_type TEXT NOT NULL DEFAULT 'written'
  CHECK(source_type IN ('written', 'ocr'));

ALTER TABLE assignment_ai_mark_drafts
  ADD COLUMN source_id TEXT;
