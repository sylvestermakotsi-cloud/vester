ALTER TABLE teacher_lab_assignments
  ADD COLUMN exam_duration_minutes INTEGER
  CHECK(exam_duration_minutes IS NULL OR exam_duration_minutes BETWEEN 1 AND 720);

ALTER TABLE laboratory_sessions
  ADD COLUMN exam_started_at TEXT;

ALTER TABLE laboratory_sessions
  ADD COLUMN exam_ends_at TEXT;

ALTER TABLE laboratory_sessions
  ADD COLUMN exam_locked_at TEXT;

CREATE INDEX idx_laboratory_sessions_exam_ends
  ON laboratory_sessions(exam_restricted, exam_ends_at, status);

CREATE TRIGGER laboratory_exam_timing_insert
BEFORE INSERT ON laboratory_sessions
WHEN NEW.exam_restricted = 1
  AND (
    NEW.exam_started_at IS NULL
    OR NEW.exam_ends_at IS NULL
    OR julianday(NEW.exam_ends_at) <= julianday(NEW.exam_started_at)
  )
BEGIN
  SELECT RAISE(ABORT, 'Controlled examination sessions require a valid start and end time.');
END;

CREATE TRIGGER laboratory_exam_timing_update
BEFORE UPDATE OF exam_started_at, exam_ends_at ON laboratory_sessions
WHEN OLD.exam_restricted = 1
  AND NEW.exam_restricted = 1
  AND (
    NEW.exam_started_at IS NOT OLD.exam_started_at
    OR NEW.exam_ends_at IS NOT OLD.exam_ends_at
  )
BEGIN
  SELECT RAISE(ABORT, 'Controlled examination timing is immutable after start.');
END;
