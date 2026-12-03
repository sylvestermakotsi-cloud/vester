CREATE TABLE learner_error_patterns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id TEXT REFERENCES learning_topics(id) ON DELETE SET NULL,
  question_fingerprint TEXT NOT NULL CHECK(length(question_fingerprint) = 64),
  question_text TEXT NOT NULL,
  wrong_count INTEGER NOT NULL DEFAULT 0 CHECK(wrong_count >= 0),
  latest_answer_correct INTEGER NOT NULL DEFAULT 0 CHECK(latest_answer_correct IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disputed', 'resolved')),
  first_source_id TEXT NOT NULL,
  latest_source_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, question_fingerprint),
  UNIQUE(id, user_id)
);

CREATE INDEX idx_learner_error_patterns_user_active
  ON learner_error_patterns(user_id, status, last_seen_at DESC);
CREATE INDEX idx_learner_error_patterns_user_topic
  ON learner_error_patterns(user_id, topic_id, status, wrong_count DESC);

CREATE TABLE learner_error_pattern_reviews (
  id TEXT PRIMARY KEY,
  pattern_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('confirmed', 'disputed', 'resolved')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(pattern_id, user_id)
    REFERENCES learner_error_patterns(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_learner_error_pattern_reviews_pattern
  ON learner_error_pattern_reviews(pattern_id, created_at DESC);

CREATE TRIGGER learner_error_pattern_reviews_immutable_update
BEFORE UPDATE ON learner_error_pattern_reviews
BEGIN
  SELECT RAISE(ABORT, 'learner error pattern reviews are immutable');
END;

CREATE TRIGGER learner_error_pattern_reviews_immutable_delete
BEFORE DELETE ON learner_error_pattern_reviews
BEGIN
  SELECT RAISE(ABORT, 'learner error pattern reviews are immutable');
END;
