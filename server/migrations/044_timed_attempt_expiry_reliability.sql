CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '{}',
  score INTEGER,
  total INTEGER NOT NULL,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  student_user_id TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  document_id TEXT,
  answers_json TEXT NOT NULL DEFAULT '{}',
  attachments_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft',
  score INTEGER,
  feedback TEXT NOT NULL DEFAULT '',
  marked_by TEXT,
  marked_at TEXT,
  started_at TEXT,
  submitted_at TEXT,
  UNIQUE(assignment_id, student_user_id)
);

ALTER TABLE attempts
  ADD COLUMN submission_reason TEXT NOT NULL DEFAULT 'manual'
  CHECK(submission_reason IN ('manual', 'time_expired'));

ALTER TABLE assignment_submissions
  ADD COLUMN submission_reason TEXT NOT NULL DEFAULT 'manual'
  CHECK(submission_reason IN ('manual', 'time_expired'));

CREATE INDEX idx_attempts_expiration
  ON attempts(started_at)
  WHERE submitted_at IS NULL;

CREATE INDEX idx_assignment_submissions_expiration
  ON assignment_submissions(started_at)
  WHERE submitted_at IS NULL AND started_at IS NOT NULL;
