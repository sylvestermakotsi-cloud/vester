ALTER TABLE teacher_lab_assignments
  ADD COLUMN assistance_mode TEXT NOT NULL DEFAULT 'guided'
  CHECK(assistance_mode IN ('guided', 'free', 'controlled_exam'));

ALTER TABLE teacher_lab_assignments
  ADD COLUMN exam_restricted INTEGER NOT NULL DEFAULT 0
  CHECK(exam_restricted IN (0, 1));

ALTER TABLE teacher_lab_assignments
  ADD COLUMN max_attempts INTEGER
  CHECK(max_attempts IS NULL OR max_attempts BETWEEN 1 AND 20);

ALTER TABLE teacher_lab_assignments
  ADD COLUMN allow_reset INTEGER NOT NULL DEFAULT 1
  CHECK(allow_reset IN (0, 1));

ALTER TABLE laboratory_sessions
  ADD COLUMN assistance_mode TEXT NOT NULL DEFAULT 'guided'
  CHECK(assistance_mode IN ('guided', 'free', 'controlled_exam'));

ALTER TABLE laboratory_sessions
  ADD COLUMN exam_restricted INTEGER NOT NULL DEFAULT 0
  CHECK(exam_restricted IN (0, 1));

ALTER TABLE laboratory_sessions
  ADD COLUMN attempt_number INTEGER NOT NULL DEFAULT 1
  CHECK(attempt_number > 0);

ALTER TABLE laboratory_sessions
  ADD COLUMN state_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE laboratory_sessions
  ADD COLUMN paused_at TEXT;

CREATE TABLE laboratory_simulation_states (
  session_id TEXT PRIMARY KEY REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE laboratory_ai_interactions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  practical_revision_id TEXT REFERENCES practical_revisions(id) ON DELETE RESTRICT,
  assistance_mode TEXT NOT NULL CHECK(assistance_mode IN ('guided', 'free')),
  request_hash TEXT NOT NULL,
  response_json TEXT NOT NULL,
  provider_name TEXT NOT NULL DEFAULT '',
  model_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_laboratory_ai_interactions_session
  ON laboratory_ai_interactions(session_id, created_at DESC);

CREATE TRIGGER laboratory_ai_interactions_no_update
BEFORE UPDATE ON laboratory_ai_interactions
BEGIN
  SELECT RAISE(ABORT, 'Laboratory AI interactions are append-only.');
END;

CREATE TRIGGER laboratory_ai_interactions_no_delete
BEFORE DELETE ON laboratory_ai_interactions
WHEN EXISTS (SELECT 1 FROM laboratory_ai_interactions WHERE id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'Laboratory AI interactions are append-only.');
END;

CREATE TABLE laboratory_attempt_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK(event_type IN (
    'started', 'paused', 'resumed', 'reset', 'state_saved', 'submitted', 'archived'
  )),
  attempt_number INTEGER NOT NULL CHECK(attempt_number > 0),
  event_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_laboratory_attempt_events_session
  ON laboratory_attempt_events(session_id, created_at DESC);

CREATE TRIGGER laboratory_attempt_events_no_update
BEFORE UPDATE ON laboratory_attempt_events
BEGIN
  SELECT RAISE(ABORT, 'Laboratory attempt events are append-only.');
END;

CREATE TRIGGER laboratory_attempt_events_no_delete
BEFORE DELETE ON laboratory_attempt_events
WHEN EXISTS (SELECT 1 FROM laboratory_attempt_events WHERE id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'Laboratory attempt events are append-only.');
END;

CREATE TRIGGER teacher_lab_assignment_exam_mode_insert
BEFORE INSERT ON teacher_lab_assignments
WHEN NEW.assistance_mode = 'controlled_exam' AND NEW.exam_restricted <> 1
BEGIN
  SELECT RAISE(ABORT, 'Controlled examinations must disable AI assistance.');
END;

CREATE TRIGGER teacher_lab_assignment_exam_mode_update
BEFORE UPDATE OF assistance_mode, exam_restricted ON teacher_lab_assignments
WHEN NEW.assistance_mode = 'controlled_exam' AND NEW.exam_restricted <> 1
BEGIN
  SELECT RAISE(ABORT, 'Controlled examinations must disable AI assistance.');
END;

CREATE TRIGGER laboratory_session_exam_mode_insert
BEFORE INSERT ON laboratory_sessions
WHEN NEW.assistance_mode = 'controlled_exam' AND NEW.exam_restricted <> 1
BEGIN
  SELECT RAISE(ABORT, 'Controlled examination sessions must disable AI assistance.');
END;

CREATE TRIGGER laboratory_session_exam_mode_update
BEFORE UPDATE OF assistance_mode, exam_restricted ON laboratory_sessions
WHEN NEW.assistance_mode = 'controlled_exam' AND NEW.exam_restricted <> 1
BEGIN
  SELECT RAISE(ABORT, 'Controlled examination sessions must disable AI assistance.');
END;
