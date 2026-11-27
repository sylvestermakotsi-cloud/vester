ALTER TABLE users ADD COLUMN profile_image_data TEXT NOT NULL DEFAULT '';

CREATE TABLE tutor_message_images (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK(media_type IN ('image/jpeg','image/png','image/webp')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE learner_activity_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  class_id TEXT REFERENCES institution_classes(id) ON DELETE SET NULL,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  score REAL,
  max_score REAL,
  duration_seconds INTEGER,
  verification_status TEXT NOT NULL DEFAULT 'recorded'
    CHECK(verification_status IN ('recorded','verified','rejected')),
  facts_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, activity_type, source_type, source_id)
);

CREATE INDEX idx_learner_activity_user_date
  ON learner_activity_events(user_id, created_at DESC);
CREATE INDEX idx_learner_activity_class_type_date
  ON learner_activity_events(class_id, activity_type, created_at);
CREATE INDEX idx_learner_activity_source
  ON learner_activity_events(source_type, source_id);

CREATE TABLE activity_ai_overviews (
  id TEXT PRIMARY KEY,
  activity_event_id TEXT NOT NULL UNIQUE
    REFERENCES learner_activity_events(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','processing','ready','failed')),
  overview_text TEXT NOT NULL DEFAULT '',
  strengths_json TEXT NOT NULL DEFAULT '[]',
  focus_areas_json TEXT NOT NULL DEFAULT '[]',
  next_steps_json TEXT NOT NULL DEFAULT '[]',
  failure_reason TEXT,
  model_name TEXT NOT NULL DEFAULT '',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_activity_ai_overviews_queue
  ON activity_ai_overviews(status, created_at);
