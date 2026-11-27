CREATE TABLE institution_online_classes (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 15 AND 240),
  meeting_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE timed_class_assessments (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 5 AND 180),
  opens_at TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE timed_class_attempts (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL REFERENCES timed_class_assessments(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers_json TEXT NOT NULL DEFAULT '{}',
  score INTEGER,
  total INTEGER NOT NULL,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT,
  UNIQUE(assessment_id, student_user_id)
);

CREATE INDEX idx_online_classes_class_start ON institution_online_classes(class_id, starts_at);
CREATE INDEX idx_timed_class_assessments_class_open ON timed_class_assessments(class_id, opens_at);
CREATE INDEX idx_timed_class_attempts_due ON timed_class_attempts(submitted_at, started_at);
