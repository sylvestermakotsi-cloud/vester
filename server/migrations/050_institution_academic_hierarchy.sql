CREATE TABLE institution_campuses (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

CREATE TABLE institution_faculties (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  campus_id TEXT REFERENCES institution_campuses(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

CREATE TABLE institution_departments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  faculty_id TEXT NOT NULL REFERENCES institution_faculties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, code)
);

ALTER TABLE academic_courses
  ADD COLUMN department_id TEXT REFERENCES institution_departments(id) ON DELETE SET NULL;

CREATE INDEX idx_campuses_institution ON institution_campuses(institution_id, status, name);
CREATE INDEX idx_faculties_institution ON institution_faculties(institution_id, status, name);
CREATE INDEX idx_departments_institution ON institution_departments(institution_id, status, name);
CREATE INDEX idx_courses_department ON academic_courses(department_id);
CREATE INDEX idx_student_enrolments_course_offering
  ON student_enrolments(institution_id, course_offering_id, status);

CREATE TRIGGER institution_faculties_campus_scope_insert
BEFORE INSERT ON institution_faculties
WHEN NEW.campus_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM institution_campuses
  WHERE id = NEW.campus_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'faculty campus must belong to its institution');
END;

CREATE TRIGGER institution_faculties_campus_scope_update
BEFORE UPDATE OF campus_id, institution_id ON institution_faculties
WHEN NEW.campus_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM institution_campuses
  WHERE id = NEW.campus_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'faculty campus must belong to its institution');
END;

CREATE TRIGGER institution_departments_faculty_scope_insert
BEFORE INSERT ON institution_departments
WHEN NOT EXISTS (
  SELECT 1 FROM institution_faculties
  WHERE id = NEW.faculty_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'department faculty must belong to its institution');
END;

CREATE TRIGGER institution_departments_faculty_scope_update
BEFORE UPDATE OF faculty_id, institution_id ON institution_departments
WHEN NOT EXISTS (
  SELECT 1 FROM institution_faculties
  WHERE id = NEW.faculty_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'department faculty must belong to its institution');
END;

CREATE TRIGGER academic_courses_department_scope_insert
BEFORE INSERT ON academic_courses
WHEN NEW.department_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM institution_departments
  WHERE id = NEW.department_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course department must belong to its institution');
END;

CREATE TRIGGER academic_courses_department_scope_update
BEFORE UPDATE OF department_id, institution_id ON academic_courses
WHEN NEW.department_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM institution_departments
  WHERE id = NEW.department_id AND institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course department must belong to its institution');
END;

CREATE TRIGGER course_offerings_scope_insert
BEFORE INSERT ON course_offerings
WHEN NOT EXISTS (
  SELECT 1 FROM academic_courses
  WHERE id = NEW.academic_course_id AND institution_id = NEW.institution_id
)
OR (NEW.academic_period_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM academic_periods
  WHERE id = NEW.academic_period_id AND institution_id = NEW.institution_id
))
BEGIN
  SELECT RAISE(ABORT, 'course offering references must belong to its institution');
END;

CREATE TRIGGER course_offerings_scope_update
BEFORE UPDATE OF institution_id, academic_course_id, academic_period_id ON course_offerings
WHEN NOT EXISTS (
  SELECT 1 FROM academic_courses
  WHERE id = NEW.academic_course_id AND institution_id = NEW.institution_id
)
OR (NEW.academic_period_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM academic_periods
  WHERE id = NEW.academic_period_id AND institution_id = NEW.institution_id
))
BEGIN
  SELECT RAISE(ABORT, 'course offering references must belong to its institution');
END;

CREATE TRIGGER unit_offerings_scope_insert
BEFORE INSERT ON unit_offerings
WHEN NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN academic_units unit ON unit.course_id = offering.academic_course_id
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
    AND unit.id = NEW.academic_unit_id
)
BEGIN
  SELECT RAISE(ABORT, 'unit offering references must belong to its institution and course');
END;

CREATE TRIGGER unit_offerings_scope_update
BEFORE UPDATE OF institution_id, course_offering_id, academic_unit_id ON unit_offerings
WHEN NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN academic_units unit ON unit.course_id = offering.academic_course_id
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
    AND unit.id = NEW.academic_unit_id
)
BEGIN
  SELECT RAISE(ABORT, 'unit offering references must belong to its institution and course');
END;

CREATE TRIGGER student_enrolments_scope_insert
BEFORE INSERT ON student_enrolments
WHEN NEW.course_offering_id IS NOT NULL AND (
  NOT EXISTS (
    SELECT 1 FROM course_offerings
    WHERE id = NEW.course_offering_id AND institution_id = NEW.institution_id
  )
  OR NOT EXISTS (
    SELECT 1 FROM institution_memberships
    WHERE institution_id = NEW.institution_id AND user_id = NEW.user_id AND role = 'student'
  )
)
BEGIN
  SELECT RAISE(ABORT, 'course enrolment must match an institution student and offering');
END;

CREATE TRIGGER student_enrolments_scope_update
BEFORE UPDATE OF institution_id, user_id, course_offering_id ON student_enrolments
WHEN NEW.course_offering_id IS NOT NULL AND (
  NOT EXISTS (
    SELECT 1 FROM course_offerings
    WHERE id = NEW.course_offering_id AND institution_id = NEW.institution_id
  )
  OR NOT EXISTS (
    SELECT 1 FROM institution_memberships
    WHERE institution_id = NEW.institution_id AND user_id = NEW.user_id AND role = 'student'
  )
)
BEGIN
  SELECT RAISE(ABORT, 'course enrolment must match an institution student and offering');
END;
