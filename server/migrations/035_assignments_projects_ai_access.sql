ALTER TABLE assignments ADD COLUMN time_limit_minutes INTEGER
  CHECK(time_limit_minutes IS NULL OR time_limit_minutes BETWEEN 1 AND 720);

ALTER TABLE assignment_submissions ADD COLUMN started_at TEXT;

CREATE TABLE learning_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  byte_size INTEGER NOT NULL CHECK(byte_size > 0),
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE assignment_assets (
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES learning_assets(id) ON DELETE CASCADE,
  student_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(assignment_id, asset_id, student_user_id)
);

CREATE UNIQUE INDEX idx_assignment_assets_teacher_unique
  ON assignment_assets(assignment_id, asset_id) WHERE student_user_id IS NULL;
CREATE UNIQUE INDEX idx_assignment_assets_submission_unique
  ON assignment_assets(assignment_id, asset_id, student_user_id) WHERE student_user_id IS NOT NULL;

CREATE TABLE portfolio_assets (
  portfolio_id TEXT NOT NULL REFERENCES learner_portfolios(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES learning_assets(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(portfolio_id, asset_id)
);

CREATE TABLE portfolio_collaborators (
  portfolio_id TEXT NOT NULL REFERENCES learner_portfolios(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'invited' CHECK(status IN ('invited', 'accepted', 'declined', 'removed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(portfolio_id, user_id)
);

CREATE TABLE class_cat_assets (
  assessment_id TEXT NOT NULL REFERENCES timed_class_assessments(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES learning_assets(id) ON DELETE CASCADE,
  PRIMARY KEY(assessment_id, asset_id)
);

CREATE TABLE user_ai_access_grants (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(expires_at > starts_at),
  UNIQUE(institution_id, user_id)
);

CREATE INDEX idx_learning_assets_user_created ON learning_assets(user_id, created_at DESC);
CREATE INDEX idx_assignment_assets_assignment ON assignment_assets(assignment_id, student_user_id);
CREATE INDEX idx_portfolio_collaborators_user ON portfolio_collaborators(user_id, status);
CREATE INDEX idx_user_ai_access_grants_active ON user_ai_access_grants(user_id, revoked_at, expires_at);
