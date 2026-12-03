CREATE TABLE learner_question_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  topic_id TEXT REFERENCES learning_topics(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL CHECK(source_type IN ('practice_assessment')),
  source_id TEXT NOT NULL,
  question_index INTEGER NOT NULL CHECK(question_index >= 0),
  question_text TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  selected_answer INTEGER CHECK(selected_answer IS NULL OR selected_answer BETWEEN 0 AND 3),
  correct_answer INTEGER NOT NULL CHECK(correct_answer BETWEEN 0 AND 3),
  is_correct INTEGER NOT NULL CHECK(is_correct IN (0, 1)),
  explanation TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, source_type, source_id, question_index)
);

CREATE TABLE learner_mastery_evidence (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK(source_type IN ('practice_assessment')),
  source_id TEXT NOT NULL,
  score REAL NOT NULL,
  maximum_score REAL NOT NULL CHECK(maximum_score > 0),
  mastery_score_after REAL NOT NULL CHECK(mastery_score_after BETWEEN 0 AND 100),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, source_type, source_id, topic_id)
);

CREATE INDEX idx_learner_question_attempts_user_recent
  ON learner_question_attempts(user_id, submitted_at DESC);
CREATE INDEX idx_learner_question_attempts_user_topic
  ON learner_question_attempts(user_id, topic_id, is_correct, submitted_at DESC);
CREATE INDEX idx_learner_mastery_evidence_user_topic
  ON learner_mastery_evidence(user_id, topic_id, recorded_at DESC);
