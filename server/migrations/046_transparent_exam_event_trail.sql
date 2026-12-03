CREATE TABLE assessment_attempt_events (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES timed_class_attempts(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL CHECK(sequence_no >= 1),
  event_type TEXT NOT NULL CHECK(event_type IN (
    'attempt_started',
    'answer_saved',
    'attempt_submitted',
    'attempt_timed_out',
    'teacher_reviewed',
    'appeal_opened',
    'appeal_decision'
  )),
  actor_role TEXT NOT NULL CHECK(actor_role IN ('student', 'teacher', 'system')),
  occurred_at TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  previous_hash TEXT NOT NULL DEFAULT '',
  event_hash TEXT NOT NULL,
  UNIQUE(attempt_id, sequence_no)
);

CREATE INDEX idx_assessment_attempt_events_attempt_sequence
  ON assessment_attempt_events(attempt_id, sequence_no);

CREATE TRIGGER assessment_attempt_events_no_update
BEFORE UPDATE ON assessment_attempt_events
BEGIN
  SELECT RAISE(ABORT, 'Assessment attempt events are append-only.');
END;

CREATE TRIGGER assessment_attempt_events_no_delete
BEFORE DELETE ON assessment_attempt_events
WHEN EXISTS (
  SELECT 1 FROM timed_class_attempts WHERE id = OLD.attempt_id
)
BEGIN
  SELECT RAISE(ABORT, 'Assessment attempt events are append-only.');
END;
