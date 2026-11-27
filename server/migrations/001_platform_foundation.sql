CREATE TABLE institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'KE',
  timezone TEXT NOT NULL DEFAULT 'Africa/Nairobi',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE institution_memberships (
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('student', 'parent', 'teacher', 'lecturer', 'tutor', 'content_manager', 'administrator', 'super_admin')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (institution_id, user_id)
);

CREATE TABLE academic_levels (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(institution_id, name)
);

CREATE TABLE academic_programmes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  academic_level_id TEXT REFERENCES academic_levels(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  qualification TEXT NOT NULL DEFAULT '',
  UNIQUE(institution_id, name)
);

CREATE TABLE academic_courses (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  programme_id TEXT REFERENCES academic_programmes(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  credits REAL,
  UNIQUE(institution_id, code)
);

CREATE TABLE academic_units (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES academic_courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  semester TEXT NOT NULL DEFAULT '',
  UNIQUE(course_id, name)
);

CREATE TABLE grading_schemes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  definition_json TEXT NOT NULL,
  UNIQUE(institution_id, name)
);

CREATE INDEX idx_memberships_user_role ON institution_memberships(user_id, role);
CREATE INDEX idx_levels_institution_order ON academic_levels(institution_id, sort_order);
CREATE INDEX idx_programmes_institution ON academic_programmes(institution_id);
CREATE INDEX idx_courses_programme ON academic_courses(programme_id);
CREATE INDEX idx_units_course ON academic_units(course_id);
