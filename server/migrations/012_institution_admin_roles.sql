PRAGMA foreign_keys = OFF;

ALTER TABLE institution_memberships RENAME TO institution_memberships_legacy;

CREATE TABLE institution_memberships (
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN (
    'student', 'parent', 'teacher', 'lecturer', 'tutor', 'content_manager',
    'administrator', 'registrar', 'admissions_officer', 'finance_officer',
    'safeguarding_officer', 'super_admin'
  )),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (institution_id, user_id)
);

INSERT INTO institution_memberships (institution_id, user_id, role, created_at)
SELECT institution_id, user_id, role, created_at
FROM institution_memberships_legacy;

DROP TABLE institution_memberships_legacy;

CREATE INDEX idx_memberships_user_role ON institution_memberships(user_id, role);

PRAGMA foreign_keys = ON;
