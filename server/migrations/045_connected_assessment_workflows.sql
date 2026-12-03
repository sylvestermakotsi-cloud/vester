CREATE TABLE IF NOT EXISTS assessment_questions (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  institution_id TEXT,
  question_type TEXT NOT NULL DEFAULT 'multiple-choice',
  prompt TEXT NOT NULL,
  content_json TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assessment_questions_owner
  ON assessment_questions(owner_user_id, active, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_assessment_questions_owner_content
  ON assessment_questions(owner_user_id, question_type, prompt, content_json);

CREATE TABLE IF NOT EXISTS assessment_versions (
  id TEXT PRIMARY KEY,
  assessment_type TEXT NOT NULL CHECK(assessment_type IN ('personal', 'timed-cat')),
  assessment_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version >= 1),
  questions_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(assessment_type, assessment_id, version)
);

ALTER TABLE timed_class_attempts
  ADD COLUMN form_json TEXT;

ALTER TABLE timed_class_attempts
  ADD COLUMN original_score INTEGER;

ALTER TABLE timed_class_attempts
  ADD COLUMN revised_score INTEGER;

ALTER TABLE attempts
  ADD COLUMN form_json TEXT;

INSERT INTO assessment_versions (id, assessment_type, assessment_id, owner_user_id, version, questions_json)
SELECT lower(hex(randomblob(16))), 'timed-cat', assessment.id, assessment.teacher_user_id, 1, assessment.questions_json
FROM timed_class_assessments assessment
WHERE NOT EXISTS (
  SELECT 1 FROM assessment_versions version
  WHERE version.assessment_type = 'timed-cat'
    AND version.assessment_id = assessment.id
);

UPDATE timed_class_attempts
SET form_json = (
  SELECT assessment.questions_json
  FROM timed_class_assessments assessment
  WHERE assessment.id = timed_class_attempts.assessment_id
)
WHERE form_json IS NULL;

CREATE TABLE IF NOT EXISTS assessment_appeals (
  id TEXT PRIMARY KEY,
  assessment_type TEXT NOT NULL CHECK(assessment_type IN ('timed-cat')),
  assessment_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  student_user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK(status IN ('open', 'under_review', 'resolved', 'declined')),
  original_score INTEGER,
  original_total INTEGER,
  revision_score INTEGER,
  resolution TEXT,
  resolved_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  FOREIGN KEY(student_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(resolved_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(assessment_type, attempt_id, student_user_id)
);

CREATE INDEX IF NOT EXISTS idx_assessment_appeals_assessment
  ON assessment_appeals(assessment_id, status, created_at);

CREATE TABLE IF NOT EXISTS assessment_appeal_decisions (
  id TEXT PRIMARY KEY,
  appeal_id TEXT NOT NULL REFERENCES assessment_appeals(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('under_review', 'resolved', 'declined')),
  resolution TEXT,
  revision_score INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_assessment_appeal_decisions_appeal
  ON assessment_appeal_decisions(appeal_id, created_at);

CREATE TRIGGER IF NOT EXISTS assessment_versions_no_update
BEFORE UPDATE ON assessment_versions
BEGIN
  SELECT RAISE(ABORT, 'Assessment versions are immutable.');
END;

