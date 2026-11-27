ALTER TABLE institution_online_classes ADD COLUMN started_at TEXT;
ALTER TABLE institution_online_classes ADD COLUMN ended_at TEXT;
ALTER TABLE institution_online_classes ADD COLUMN teacher_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE institution_online_classes ADD COLUMN teacher_last_seen_at TEXT;

CREATE TABLE institution_online_class_attendance (
  session_id TEXT NOT NULL REFERENCES institution_online_classes(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at TEXT,
  attended_seconds INTEGER NOT NULL DEFAULT 0 CHECK(attended_seconds >= 0),
  PRIMARY KEY (session_id, student_user_id)
);

CREATE INDEX idx_online_class_attendance_student
  ON institution_online_class_attendance(student_user_id, session_id);
