CREATE TABLE IF NOT EXISTS education_frameworks (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  institution_types_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS education_curriculum_versions (
  id TEXT PRIMARY KEY,
  framework_id TEXT NOT NULL REFERENCES education_frameworks(id) ON DELETE CASCADE,
  version_code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
  effective_from TEXT,
  effective_to TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(framework_id, version_code)
);

CREATE TABLE IF NOT EXISTS learner_education_contexts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  education_pathway TEXT NOT NULL,
  institution_type TEXT NOT NULL DEFAULT '',
  education_level TEXT NOT NULL DEFAULT '',
  programme_id TEXT REFERENCES academic_programmes(id) ON DELETE SET NULL,
  programme_version_id TEXT,
  curriculum_id TEXT REFERENCES curricula(id) ON DELETE SET NULL,
  curriculum_version_id TEXT REFERENCES education_curriculum_versions(id) ON DELETE SET NULL,
  grade_or_cohort TEXT NOT NULL DEFAULT '',
  academic_year TEXT NOT NULL DEFAULT '',
  period_name TEXT NOT NULL DEFAULT '',
  period_type TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'profile' CHECK(source IN ('profile','institution','registry','migration')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_learner_education_context_institution
  ON learner_education_contexts(institution_id, education_pathway);
CREATE INDEX IF NOT EXISTS idx_learner_education_context_programme
  ON learner_education_contexts(programme_id, programme_version_id);

CREATE TABLE IF NOT EXISTS academic_periods (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  period_type TEXT NOT NULL DEFAULT 'semester',
  starts_on TEXT,
  ends_on TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','active','closed','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

CREATE TABLE IF NOT EXISTS programme_versions (
  id TEXT PRIMARY KEY,
  programme_id TEXT NOT NULL REFERENCES academic_programmes(id) ON DELETE CASCADE,
  version_code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
  effective_from TEXT,
  effective_to TEXT,
  requirements_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(programme_id, version_code)
);

CREATE TABLE IF NOT EXISTS course_offerings (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  academic_course_id TEXT NOT NULL REFERENCES academic_courses(id) ON DELETE CASCADE,
  programme_version_id TEXT REFERENCES programme_versions(id) ON DELETE SET NULL,
  academic_period_id TEXT REFERENCES academic_periods(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','open','active','closed','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

CREATE TABLE IF NOT EXISTS unit_offerings (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_offering_id TEXT NOT NULL REFERENCES course_offerings(id) ON DELETE CASCADE,
  academic_unit_id TEXT NOT NULL REFERENCES academic_units(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  credit_hours REAL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','open','active','closed','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, course_offering_id, code)
);

CREATE TABLE IF NOT EXISTS student_enrolments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  programme_id TEXT REFERENCES academic_programmes(id) ON DELETE SET NULL,
  programme_version_id TEXT REFERENCES programme_versions(id) ON DELETE SET NULL,
  course_offering_id TEXT REFERENCES course_offerings(id) ON DELETE SET NULL,
  unit_offering_id TEXT REFERENCES unit_offerings(id) ON DELETE SET NULL,
  academic_period_id TEXT REFERENCES academic_periods(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('applied','registered','active','completed','withdrawn','suspended','deferred')),
  registered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_student_enrolments_learner
  ON student_enrolments(institution_id, user_id, status);
CREATE INDEX IF NOT EXISTS idx_student_enrolments_offering
  ON student_enrolments(unit_offering_id, status);

INSERT OR IGNORE INTO education_frameworks
  (id, code, name, institution_types_json, metadata_json)
VALUES
  ('framework-cbe', 'CBE', 'Competency-Based Education', '["early_learning_centre","primary_school","secondary_school"]', '{"gradeBands":"pre-primary,lower-primary,upper-primary,junior-school,specialized-senior-school","competencyPortfolio":true}'),
  ('framework-844', 'LEGACY_8_4_4', 'Legacy 8-4-4', '["primary_school","secondary_school"]', '{"preserveOriginalRecords":true,"historical":true}'),
  ('framework-tvet', 'TVET', 'Technical and Vocational Education and Training', '["technical_vocational_institute","college","polytechnic"]', '{"competencyUnits":true,"industrialAttachment":true}'),
  ('framework-higher-ed', 'HIGHER_ED', 'Higher Education', '["college","polytechnic","university"]', '{"units":true,"semesterOrTerm":true,"research":true}'),
  ('framework-professional', 'PROFESSIONAL', 'Professional and Continuing Education', '["professional_institute","adult_learning_centre","independent"]', '{"credentials":true,"cpd":true}');
