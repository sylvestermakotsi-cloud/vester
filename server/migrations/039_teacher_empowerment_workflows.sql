CREATE TABLE teacher_parent_messages (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'sent')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT
);

CREATE INDEX idx_teacher_parent_messages_inbox
  ON teacher_parent_messages(guardian_user_id, status, sent_at DESC);
CREATE INDEX idx_teacher_parent_messages_teacher
  ON teacher_parent_messages(teacher_user_id, class_id, created_at DESC);

CREATE TABLE classroom_pulses (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TEXT
);

CREATE INDEX idx_classroom_pulses_class
  ON classroom_pulses(class_id, status, created_at DESC);

CREATE TABLE classroom_pulse_responses (
  id TEXT PRIMARY KEY,
  pulse_id TEXT NOT NULL REFERENCES classroom_pulses(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL CHECK(option_index >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(pulse_id, student_user_id)
);

CREATE TABLE teacher_growth_entries (
  id TEXT PRIMARY KEY,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK(entry_type IN ('goal', 'reflection', 'evidence')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  target_date TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'completed', 'archived')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_teacher_growth_owner
  ON teacher_growth_entries(teacher_user_id, updated_at DESC);

CREATE TABLE teacher_shared_resources (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK(resource_type IN ('lesson', 'worksheet', 'assessment', 'practical', 'other')),
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_teacher_shared_resources_catalog
  ON teacher_shared_resources(institution_id, status, resource_type, updated_at DESC);

CREATE TABLE teacher_shared_resource_versions (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES teacher_shared_resources(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(resource_id, version)
);

CREATE TABLE teacher_lab_assignments (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  laboratory_definition_id TEXT NOT NULL REFERENCES laboratory_definitions(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  procedure_json TEXT NOT NULL DEFAULT '[]',
  rubric_json TEXT NOT NULL DEFAULT '[]',
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_teacher_lab_assignments_class
  ON teacher_lab_assignments(class_id, status, due_at);

ALTER TABLE laboratory_sessions
  ADD COLUMN teacher_lab_assignment_id TEXT REFERENCES teacher_lab_assignments(id) ON DELETE SET NULL;

CREATE INDEX idx_laboratory_sessions_assignment
  ON laboratory_sessions(teacher_lab_assignment_id, user_id);
