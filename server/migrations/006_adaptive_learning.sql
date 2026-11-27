CREATE TABLE learning_topics (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prerequisite_topic_id TEXT REFERENCES learning_topics(id) ON DELETE SET NULL,
  objective TEXT NOT NULL DEFAULT '',
  UNIQUE(subject_id, name)
);

CREATE TABLE learner_mastery (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
  mastery_score REAL NOT NULL DEFAULT 0 CHECK(mastery_score >= 0 AND mastery_score <= 100),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_assessed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, topic_id)
);

CREATE TABLE learning_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK(event_type IN ('assessment', 'lesson', 'review')),
  score REAL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_topics_subject ON learning_topics(subject_id);
CREATE INDEX idx_mastery_user_subject ON learner_mastery(user_id, subject_id, mastery_score);
CREATE INDEX idx_learning_events_user_date ON learning_events(user_id, created_at DESC);
