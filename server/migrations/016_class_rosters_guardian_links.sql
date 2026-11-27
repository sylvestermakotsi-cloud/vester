ALTER TABLE institutions ADD COLUMN education_sector TEXT NOT NULL DEFAULT 'university';

CREATE TABLE institution_classes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  academic_level TEXT NOT NULL DEFAULT '',
  teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, name, teacher_user_id)
);

CREATE TABLE institution_class_students (
  class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(class_id, student_user_id)
);

CREATE TABLE guardian_link_invitations (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_email TEXT NOT NULL,
  guardian_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at TEXT,
  UNIQUE(institution_id, student_user_id, guardian_email)
);

CREATE TABLE student_guardians (
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL UNIQUE REFERENCES guardian_link_invitations(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(institution_id, student_user_id, guardian_user_id)
);

CREATE INDEX idx_classes_teacher ON institution_classes(teacher_user_id, institution_id);
CREATE INDEX idx_class_students_student ON institution_class_students(student_user_id, class_id);
CREATE INDEX idx_guardian_invitations_email ON guardian_link_invitations(guardian_email, status);
CREATE INDEX idx_student_guardians_guardian ON student_guardians(guardian_user_id, institution_id);
