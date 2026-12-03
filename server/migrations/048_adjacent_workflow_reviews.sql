ALTER TABLE agent_action_requests
  ADD COLUMN result_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE teacher_lab_evidence_reviews (
  id TEXT PRIMARY KEY,
  evidence_id TEXT NOT NULL REFERENCES laboratory_evidence(id) ON DELETE CASCADE,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK(decision IN ('verified', 'needs_revision')),
  feedback TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_lab_evidence_reviews_latest
  ON teacher_lab_evidence_reviews(evidence_id, created_at DESC);

CREATE TRIGGER teacher_lab_evidence_reviews_no_update
BEFORE UPDATE ON teacher_lab_evidence_reviews
BEGIN
  SELECT RAISE(ABORT, 'Laboratory evidence reviews are append-only.');
END;

CREATE TRIGGER teacher_lab_evidence_reviews_no_delete
BEFORE DELETE ON teacher_lab_evidence_reviews
WHEN EXISTS (
  SELECT 1 FROM laboratory_evidence WHERE id = OLD.evidence_id
)
BEGIN
  SELECT RAISE(ABORT, 'Laboratory evidence reviews are append-only.');
END;

CREATE TABLE teacher_portfolio_reviews (
  id TEXT PRIMARY KEY,
  portfolio_id TEXT NOT NULL REFERENCES learner_portfolios(id) ON DELETE CASCADE,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK(decision IN ('verified', 'needs_revision')),
  feedback TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_portfolio_reviews_latest
  ON teacher_portfolio_reviews(portfolio_id, created_at DESC);

CREATE TRIGGER teacher_portfolio_reviews_no_update
BEFORE UPDATE ON teacher_portfolio_reviews
BEGIN
  SELECT RAISE(ABORT, 'Portfolio reviews are append-only.');
END;

CREATE TRIGGER teacher_portfolio_reviews_no_delete
BEFORE DELETE ON teacher_portfolio_reviews
WHEN EXISTS (
  SELECT 1 FROM learner_portfolios WHERE id = OLD.portfolio_id
)
BEGIN
  SELECT RAISE(ABORT, 'Portfolio reviews are append-only.');
END;
