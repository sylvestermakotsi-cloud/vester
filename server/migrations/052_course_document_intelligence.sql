CREATE TABLE course_offering_staff (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_offering_id TEXT NOT NULL REFERENCES course_offerings(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(course_offering_id, user_id)
);

CREATE INDEX idx_course_offering_staff_user
  ON course_offering_staff(user_id, status, course_offering_id);

ALTER TABLE documents
  ADD COLUMN course_offering_id TEXT REFERENCES course_offerings(id) ON DELETE SET NULL;

CREATE TABLE document_series (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  course_offering_id TEXT REFERENCES course_offerings(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((course_offering_id IS NULL AND institution_id IS NULL)
     OR (course_offering_id IS NOT NULL AND institution_id IS NOT NULL))
);

CREATE TABLE document_versions (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES document_series(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK(version_number >= 1),
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  change_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(series_id, version_number)
);

INSERT INTO document_series (id, owner_user_id, title)
SELECT 'existing-series-' || id, user_id, title FROM documents;

INSERT INTO document_versions (id, series_id, document_id, version_number, uploaded_by)
SELECT 'existing-version-' || id, 'existing-series-' || id, id, 1, user_id FROM documents;

DROP INDEX idx_documents_user_hash;
CREATE UNIQUE INDEX idx_documents_user_hash
  ON documents(user_id, sha256) WHERE course_offering_id IS NULL;
CREATE INDEX idx_documents_course_hash
  ON documents(course_offering_id, sha256) WHERE course_offering_id IS NOT NULL;
CREATE INDEX idx_documents_course_offering
  ON documents(course_offering_id, status, created_at DESC);
CREATE INDEX idx_document_versions_series
  ON document_versions(series_id, version_number DESC);

CREATE TRIGGER course_offering_staff_scope_insert
BEFORE INSERT ON course_offering_staff
WHEN NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN institution_memberships membership
    ON membership.institution_id = offering.institution_id
   AND membership.user_id = NEW.user_id
   AND membership.role IN ('teacher', 'lecturer', 'tutor')
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course offering staff must be assigned educators from the same institution');
END;

CREATE TRIGGER course_offering_staff_scope_update
BEFORE UPDATE OF institution_id, course_offering_id, user_id ON course_offering_staff
WHEN NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN institution_memberships membership
    ON membership.institution_id = offering.institution_id
   AND membership.user_id = NEW.user_id
   AND membership.role IN ('teacher', 'lecturer', 'tutor')
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course offering staff must be assigned educators from the same institution');
END;

CREATE TRIGGER documents_course_scope_insert
BEFORE INSERT ON documents
WHEN NEW.course_offering_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN course_offering_staff staff
    ON staff.course_offering_id = offering.id
   AND staff.user_id = NEW.user_id
   AND staff.status = 'active'
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course document must be uploaded by assigned staff for its institution');
END;

CREATE TRIGGER documents_course_scope_update
BEFORE UPDATE OF institution_id, course_offering_id, user_id ON documents
WHEN NEW.course_offering_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM course_offerings offering
  JOIN course_offering_staff staff
    ON staff.course_offering_id = offering.id
   AND staff.user_id = NEW.user_id
   AND staff.status = 'active'
  WHERE offering.id = NEW.course_offering_id
    AND offering.institution_id = NEW.institution_id
)
BEGIN
  SELECT RAISE(ABORT, 'course document must be uploaded by assigned staff for its institution');
END;

CREATE TRIGGER document_versions_scope_insert
BEFORE INSERT ON document_versions
WHEN NOT EXISTS (
  SELECT 1 FROM documents document
  JOIN document_series series ON series.id = NEW.series_id
  WHERE document.id = NEW.document_id
    AND document.course_offering_id IS series.course_offering_id
    AND document.user_id = NEW.uploaded_by
    AND (
      (series.course_offering_id IS NULL AND series.owner_user_id = NEW.uploaded_by)
      OR EXISTS (
        SELECT 1 FROM course_offering_staff staff
        WHERE staff.course_offering_id = series.course_offering_id
          AND staff.user_id = NEW.uploaded_by AND staff.status = 'active'
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'document version must match its private owner or assigned course staff');
END;

CREATE TRIGGER document_versions_scope_update
BEFORE UPDATE OF series_id, document_id, uploaded_by ON document_versions
WHEN NOT EXISTS (
  SELECT 1 FROM documents document
  JOIN document_series series ON series.id = NEW.series_id
  WHERE document.id = NEW.document_id
    AND document.course_offering_id IS series.course_offering_id
    AND document.user_id = NEW.uploaded_by
    AND (
      (series.course_offering_id IS NULL AND series.owner_user_id = NEW.uploaded_by)
      OR EXISTS (
        SELECT 1 FROM course_offering_staff staff
        WHERE staff.course_offering_id = series.course_offering_id
          AND staff.user_id = NEW.uploaded_by AND staff.status = 'active'
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'document version must match its private owner or assigned course staff');
END;
