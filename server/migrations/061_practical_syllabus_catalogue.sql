CREATE TABLE practical_catalogues (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE RESTRICT,
  country_code TEXT NOT NULL CHECK(length(country_code) = 2 AND country_code = upper(country_code)),
  education_pathway TEXT NOT NULL CHECK(education_pathway IN ('cbe', 'legacy_8_4_4', 'tvet', 'university', 'other')),
  curriculum_id TEXT REFERENCES curricula(id) ON DELETE RESTRICT,
  curriculum_version_id TEXT REFERENCES education_curriculum_versions(id) ON DELETE RESTRICT,
  catalogue_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'archived')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, country_code, catalogue_code)
);

CREATE UNIQUE INDEX idx_practical_catalogues_global_code
  ON practical_catalogues(country_code, catalogue_code)
  WHERE institution_id IS NULL;

CREATE INDEX idx_practical_catalogues_pathway_status
  ON practical_catalogues(country_code, education_pathway, status);

CREATE TABLE practical_sources (
  id TEXT PRIMARY KEY,
  catalogue_id TEXT NOT NULL REFERENCES practical_catalogues(id) ON DELETE RESTRICT,
  source_kind TEXT NOT NULL CHECK(source_kind IN (
    'official_curriculum', 'official_exam', 'teacher_upload', 'academic_reference', 'platform_internal'
  )),
  authority_name TEXT NOT NULL DEFAULT '',
  document_title TEXT NOT NULL,
  document_revision TEXT NOT NULL DEFAULT '',
  publication_date TEXT,
  source_url TEXT,
  source_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  source_reference TEXT NOT NULL DEFAULT '',
  permission_status TEXT NOT NULL DEFAULT 'unknown' CHECK(permission_status IN (
    'unknown', 'reference_only', 'open_license', 'permission_granted', 'restricted', 'not_applicable'
  )),
  license_name TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK(verification_status IN (
    'unreviewed', 'verified', 'rejected'
  )),
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(
    source_kind = 'platform_internal'
    OR length(trim(COALESCE(source_url, ''))) > 0
    OR source_document_id IS NOT NULL
  )
);

CREATE INDEX idx_practical_sources_catalogue
  ON practical_sources(catalogue_id, verification_status, source_kind);

CREATE TABLE practical_source_review_events (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES practical_sources(id) ON DELETE RESTRICT,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  verification_status TEXT NOT NULL CHECK(verification_status IN ('verified', 'rejected')),
  permission_status TEXT NOT NULL CHECK(permission_status IN (
    'unknown', 'reference_only', 'open_license', 'permission_granted', 'restricted', 'not_applicable'
  )),
  license_name TEXT NOT NULL DEFAULT '',
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_practical_source_review_events_source
  ON practical_source_review_events(source_id, created_at DESC);

CREATE TRIGGER practical_source_review_events_no_update
BEFORE UPDATE ON practical_source_review_events
BEGIN
  SELECT RAISE(ABORT, 'Practical source review events are append-only.');
END;

CREATE TRIGGER practical_source_review_events_no_delete
BEFORE DELETE ON practical_source_review_events
BEGIN
  SELECT RAISE(ABORT, 'Practical source review events are append-only.');
END;

CREATE TABLE practical_activities (
  id TEXT PRIMARY KEY,
  catalogue_id TEXT NOT NULL REFERENCES practical_catalogues(id) ON DELETE RESTRICT,
  activity_code TEXT NOT NULL,
  classification TEXT NOT NULL CHECK(classification IN (
    'official_curriculum', 'official_exam', 'supplementary', 'teacher_created', 'advanced_research'
  )),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(catalogue_id, activity_code)
);

CREATE INDEX idx_practical_activities_catalogue
  ON practical_activities(catalogue_id, classification);

CREATE TABLE practical_revisions (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES practical_activities(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK(revision > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft', 'awaiting_review', 'verified', 'published', 'under_revision', 'archived'
  )),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  subject_code TEXT NOT NULL DEFAULT '',
  subject_name TEXT NOT NULL DEFAULT '',
  grade_or_programme TEXT NOT NULL DEFAULT '',
  strand_or_module TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  supported_modes_json TEXT NOT NULL DEFAULT '[]',
  objectives_json TEXT NOT NULL DEFAULT '[]',
  apparatus_json TEXT NOT NULL DEFAULT '[]',
  materials_json TEXT NOT NULL DEFAULT '[]',
  hazards_json TEXT NOT NULL DEFAULT '[]',
  safety_precautions_json TEXT NOT NULL DEFAULT '[]',
  ppe_json TEXT NOT NULL DEFAULT '[]',
  procedure_json TEXT NOT NULL DEFAULT '[]',
  scientific_principles_json TEXT NOT NULL DEFAULT '[]',
  expected_observations_json TEXT NOT NULL DEFAULT '[]',
  analysis_questions_json TEXT NOT NULL DEFAULT '[]',
  assessment_rubric_json TEXT NOT NULL DEFAULT '[]',
  report_requirements_json TEXT NOT NULL DEFAULT '[]',
  accessibility_notes_json TEXT NOT NULL DEFAULT '[]',
  laboratory_definition_id TEXT REFERENCES laboratory_definitions(id) ON DELETE RESTRICT,
  author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(activity_id, revision)
);

CREATE UNIQUE INDEX idx_practical_revisions_one_published
  ON practical_revisions(activity_id)
  WHERE status = 'published';

CREATE INDEX idx_practical_revisions_discovery
  ON practical_revisions(subject_code, grade_or_programme, topic, status);

CREATE INDEX idx_practical_revisions_definition
  ON practical_revisions(laboratory_definition_id);

CREATE TABLE practical_revision_sources (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES practical_revisions(id) ON DELETE RESTRICT,
  source_id TEXT NOT NULL REFERENCES practical_sources(id) ON DELETE RESTRICT,
  page_reference TEXT NOT NULL DEFAULT '',
  section_reference TEXT NOT NULL DEFAULT '',
  attribution_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(revision_id, source_id, page_reference, section_reference)
);

CREATE INDEX idx_practical_revision_sources_source
  ON practical_revision_sources(source_id, revision_id);

CREATE TABLE practical_revision_curriculum_links (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES practical_revisions(id) ON DELETE RESTRICT,
  outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE RESTRICT,
  academic_unit_id TEXT REFERENCES academic_units(id) ON DELETE RESTRICT,
  mapping_status TEXT NOT NULL DEFAULT 'unverified' CHECK(mapping_status IN ('unverified', 'verified', 'rejected')),
  mapping_note TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((outcome_id IS NOT NULL) <> (academic_unit_id IS NOT NULL))
);

CREATE UNIQUE INDEX idx_practical_revision_outcome_unique
  ON practical_revision_curriculum_links(revision_id, outcome_id)
  WHERE outcome_id IS NOT NULL;

CREATE UNIQUE INDEX idx_practical_revision_unit_unique
  ON practical_revision_curriculum_links(revision_id, academic_unit_id)
  WHERE academic_unit_id IS NOT NULL;

CREATE INDEX idx_practical_curriculum_outcome
  ON practical_revision_curriculum_links(outcome_id, mapping_status);

CREATE INDEX idx_practical_curriculum_unit
  ON practical_revision_curriculum_links(academic_unit_id, mapping_status);

CREATE TABLE practical_review_events (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES practical_revisions(id) ON DELETE RESTRICT,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN (
    'submitted', 'approved', 'published', 'requested_changes', 'archived', 'rejected'
  )),
  feedback TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_practical_review_events_revision
  ON practical_review_events(revision_id, created_at);

CREATE TRIGGER practical_review_events_no_update
BEFORE UPDATE ON practical_review_events
BEGIN
  SELECT RAISE(ABORT, 'Practical review events are append-only.');
END;

CREATE TRIGGER practical_review_events_no_delete
BEFORE DELETE ON practical_review_events
BEGIN
  SELECT RAISE(ABORT, 'Practical review events are append-only.');
END;

CREATE TRIGGER practical_revision_published_content_immutable
BEFORE UPDATE OF
  activity_id, revision, title, summary, subject_code, subject_name, grade_or_programme,
  strand_or_module, topic, supported_modes_json, objectives_json, apparatus_json,
  materials_json, hazards_json, safety_precautions_json, ppe_json, procedure_json,
  scientific_principles_json, expected_observations_json, analysis_questions_json,
  assessment_rubric_json, report_requirements_json, accessibility_notes_json,
  laboratory_definition_id
ON practical_revisions
WHEN OLD.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Create a new draft revision to change practical content.');
END;

CREATE TRIGGER practical_revision_sources_published_immutable_insert
BEFORE INSERT ON practical_revision_sources
WHEN (SELECT status FROM practical_revisions WHERE id = NEW.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published practical provenance is immutable.');
END;

CREATE TRIGGER practical_revision_sources_published_immutable_update
BEFORE UPDATE ON practical_revision_sources
WHEN (SELECT status FROM practical_revisions WHERE id = OLD.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published practical provenance is immutable.');
END;

CREATE TRIGGER practical_revision_sources_published_immutable_delete
BEFORE DELETE ON practical_revision_sources
WHEN (SELECT status FROM practical_revisions WHERE id = OLD.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published practical provenance is immutable.');
END;

CREATE TRIGGER practical_revision_links_published_immutable_insert
BEFORE INSERT ON practical_revision_curriculum_links
WHEN (SELECT status FROM practical_revisions WHERE id = NEW.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published curriculum mappings are immutable.');
END;

CREATE TRIGGER practical_revision_links_published_immutable_update
BEFORE UPDATE ON practical_revision_curriculum_links
WHEN (SELECT status FROM practical_revisions WHERE id = OLD.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published curriculum mappings are immutable.');
END;

CREATE TRIGGER practical_revision_links_published_immutable_delete
BEFORE DELETE ON practical_revision_curriculum_links
WHEN (SELECT status FROM practical_revisions WHERE id = OLD.revision_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Published curriculum mappings are immutable.');
END;

CREATE TABLE laboratory_evidence_measurements (
  evidence_id TEXT NOT NULL REFERENCES laboratory_evidence(id) ON DELETE CASCADE,
  measurement_id TEXT NOT NULL REFERENCES laboratory_measurements(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(evidence_id, measurement_id)
);

CREATE INDEX idx_laboratory_evidence_measurements_measurement
  ON laboratory_evidence_measurements(measurement_id, evidence_id);

CREATE TRIGGER laboratory_evidence_measurements_same_session
BEFORE INSERT ON laboratory_evidence_measurements
WHEN (
  SELECT session_id FROM laboratory_evidence WHERE id = NEW.evidence_id
) IS NOT (
  SELECT session_id FROM laboratory_measurements WHERE id = NEW.measurement_id
)
BEGIN
  SELECT RAISE(ABORT, 'Evidence and measurement must belong to the same laboratory session.');
END;

CREATE TRIGGER laboratory_evidence_measurements_same_session_update
BEFORE UPDATE OF evidence_id, measurement_id ON laboratory_evidence_measurements
WHEN (
  SELECT session_id FROM laboratory_evidence WHERE id = NEW.evidence_id
) IS NOT (
  SELECT session_id FROM laboratory_measurements WHERE id = NEW.measurement_id
)
BEGIN
  SELECT RAISE(ABORT, 'Evidence and measurement must belong to the same laboratory session.');
END;

CREATE TABLE laboratory_reports (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  practical_revision_id TEXT REFERENCES practical_revisions(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK(version > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'assessed', 'returned', 'archived')),
  report_json TEXT NOT NULL DEFAULT '{}',
  submitted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(session_id, version)
);

CREATE INDEX idx_laboratory_reports_session
  ON laboratory_reports(session_id, version DESC);

CREATE INDEX idx_laboratory_reports_revision
  ON laboratory_reports(practical_revision_id, status);

CREATE TRIGGER laboratory_report_content_immutable_after_submit
BEFORE UPDATE OF report_json, session_id, user_id, practical_revision_id, version
ON laboratory_reports
WHEN OLD.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Create a new draft report version after submission.');
END;

CREATE TABLE laboratory_report_reviews (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES laboratory_reports(id) ON DELETE CASCADE,
  reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK(decision IN ('verified', 'needs_revision')),
  feedback TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(decision <> 'needs_revision' OR length(trim(feedback)) > 0)
);

CREATE INDEX idx_laboratory_report_reviews_latest
  ON laboratory_report_reviews(report_id, created_at DESC);

CREATE TRIGGER laboratory_report_reviews_no_update
BEFORE UPDATE ON laboratory_report_reviews
BEGIN
  SELECT RAISE(ABORT, 'Laboratory report reviews are append-only.');
END;

CREATE TRIGGER laboratory_report_reviews_no_delete
BEFORE DELETE ON laboratory_report_reviews
WHEN EXISTS (SELECT 1 FROM laboratory_reports WHERE id = OLD.report_id)
BEGIN
  SELECT RAISE(ABORT, 'Laboratory report reviews are append-only.');
END;

ALTER TABLE teacher_lab_assignments
  ADD COLUMN practical_revision_id TEXT REFERENCES practical_revisions(id) ON DELETE RESTRICT;

ALTER TABLE laboratory_sessions
  ADD COLUMN practical_revision_id TEXT REFERENCES practical_revisions(id) ON DELETE RESTRICT;

ALTER TABLE laboratory_sessions
  ADD COLUMN completion_mode TEXT NOT NULL DEFAULT 'simulation'
    CHECK(completion_mode IN ('simulation', 'physical_practical', 'data_investigation', 'guided_demonstration', 'other'));

CREATE TRIGGER practical_revision_sources_same_catalogue_insert
BEFORE INSERT ON practical_revision_sources
WHEN NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_sources source ON source.id = NEW.source_id
  WHERE revision.id = NEW.revision_id AND activity.catalogue_id = source.catalogue_id
)
BEGIN
  SELECT RAISE(ABORT, 'Practical source must belong to the revision catalogue.');
END;

CREATE TRIGGER practical_revision_sources_same_catalogue_update
BEFORE UPDATE OF revision_id, source_id ON practical_revision_sources
WHEN NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_sources source ON source.id = NEW.source_id
  WHERE revision.id = NEW.revision_id AND activity.catalogue_id = source.catalogue_id
)
BEGIN
  SELECT RAISE(ABORT, 'Practical source must belong to the revision catalogue.');
END;

CREATE TRIGGER practical_sources_verified_revision_immutable
BEFORE UPDATE ON practical_sources
WHEN EXISTS (
  SELECT 1 FROM practical_revision_sources link
  JOIN practical_revisions revision ON revision.id = link.revision_id
  WHERE link.source_id = OLD.id AND revision.status IN ('verified', 'published', 'archived')
)
BEGIN
  SELECT RAISE(ABORT, 'Create a new source record to change verified practical provenance.');
END;

CREATE TRIGGER teacher_lab_assignments_practical_scope_insert
BEFORE INSERT ON teacher_lab_assignments
WHEN NEW.practical_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
  JOIN institution_classes class ON class.id = NEW.class_id
  WHERE revision.id = NEW.practical_revision_id
    AND revision.status = 'published'
    AND activity.classification <> 'official_exam'
    AND catalogue.status = 'published'
    AND (catalogue.institution_id IS NULL OR catalogue.institution_id = class.institution_id)
    AND NOT EXISTS (
      SELECT 1 FROM practical_revision_sources link
      JOIN practical_sources source ON source.id = link.source_id
      WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
    )
    AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = NEW.laboratory_definition_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Published practical is not available to this class and laboratory.');
END;

CREATE TRIGGER teacher_lab_assignments_practical_scope_update
BEFORE UPDATE OF practical_revision_id, class_id, laboratory_definition_id ON teacher_lab_assignments
WHEN NEW.practical_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
  JOIN institution_classes class ON class.id = NEW.class_id
  WHERE revision.id = NEW.practical_revision_id
    AND revision.status = 'published'
    AND activity.classification <> 'official_exam'
    AND catalogue.status = 'published'
    AND (catalogue.institution_id IS NULL OR catalogue.institution_id = class.institution_id)
    AND NOT EXISTS (
      SELECT 1 FROM practical_revision_sources link
      JOIN practical_sources source ON source.id = link.source_id
      WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
    )
    AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = NEW.laboratory_definition_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Published practical is not available to this class and laboratory.');
END;

CREATE TRIGGER laboratory_sessions_practical_scope_insert
BEFORE INSERT ON laboratory_sessions
WHEN (NEW.teacher_lab_assignment_id IS NULL AND NEW.practical_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
  WHERE revision.id = NEW.practical_revision_id
    AND revision.status = 'published'
    AND catalogue.status = 'published'
    AND activity.classification <> 'official_exam'
    AND (catalogue.institution_id IS NULL OR catalogue.institution_id = NEW.institution_id)
    AND NOT EXISTS (
      SELECT 1 FROM practical_revision_sources link
      JOIN practical_sources source ON source.id = link.source_id
      WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
    )
    AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = NEW.laboratory_definition_id)
))
OR (NEW.teacher_lab_assignment_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM teacher_lab_assignments assignment
  JOIN institution_classes class ON class.id = assignment.class_id
  WHERE assignment.id = NEW.teacher_lab_assignment_id
    AND assignment.status = 'published'
    AND assignment.laboratory_definition_id = NEW.laboratory_definition_id
    AND class.institution_id IS NEW.institution_id
    AND assignment.practical_revision_id IS NEW.practical_revision_id
    AND (assignment.practical_revision_id IS NULL OR EXISTS (
      SELECT 1 FROM practical_revisions revision
      JOIN practical_activities activity ON activity.id = revision.activity_id
      JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
      WHERE revision.id = assignment.practical_revision_id
        AND revision.status IN ('published', 'archived')
        AND activity.classification <> 'official_exam'
        AND (catalogue.institution_id IS NULL OR catalogue.institution_id = class.institution_id)
        AND NOT EXISTS (
          SELECT 1 FROM practical_revision_sources link
          JOIN practical_sources source ON source.id = link.source_id
          WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
        )
        AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = assignment.laboratory_definition_id)
    ))
))
BEGIN
  SELECT RAISE(ABORT, 'Practical session link is not valid for this laboratory assignment.');
END;

CREATE TRIGGER laboratory_sessions_practical_scope_update
BEFORE UPDATE OF practical_revision_id, teacher_lab_assignment_id, laboratory_definition_id, institution_id ON laboratory_sessions
WHEN (NEW.teacher_lab_assignment_id IS NULL AND NEW.practical_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM practical_revisions revision
  JOIN practical_activities activity ON activity.id = revision.activity_id
  JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
  WHERE revision.id = NEW.practical_revision_id
    AND revision.status = 'published'
    AND catalogue.status = 'published'
    AND activity.classification <> 'official_exam'
    AND (catalogue.institution_id IS NULL OR catalogue.institution_id = NEW.institution_id)
    AND NOT EXISTS (
      SELECT 1 FROM practical_revision_sources link
      JOIN practical_sources source ON source.id = link.source_id
      WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
    )
    AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = NEW.laboratory_definition_id)
))
OR (NEW.teacher_lab_assignment_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM teacher_lab_assignments assignment
  JOIN institution_classes class ON class.id = assignment.class_id
  WHERE assignment.id = NEW.teacher_lab_assignment_id
    AND assignment.status = 'published'
    AND assignment.laboratory_definition_id = NEW.laboratory_definition_id
    AND class.institution_id IS NEW.institution_id
    AND assignment.practical_revision_id IS NEW.practical_revision_id
    AND (assignment.practical_revision_id IS NULL OR EXISTS (
      SELECT 1 FROM practical_revisions revision
      JOIN practical_activities activity ON activity.id = revision.activity_id
      JOIN practical_catalogues catalogue ON catalogue.id = activity.catalogue_id
      WHERE revision.id = assignment.practical_revision_id
        AND revision.status IN ('published', 'archived')
        AND activity.classification <> 'official_exam'
        AND (catalogue.institution_id IS NULL OR catalogue.institution_id = class.institution_id)
        AND NOT EXISTS (
          SELECT 1 FROM practical_revision_sources link
          JOIN practical_sources source ON source.id = link.source_id
          WHERE link.revision_id = revision.id AND source.source_kind = 'official_exam'
        )
        AND (revision.laboratory_definition_id IS NULL OR revision.laboratory_definition_id = assignment.laboratory_definition_id)
    ))
))
BEGIN
  SELECT RAISE(ABORT, 'Practical session link is not valid for this laboratory assignment.');
END;

CREATE TRIGGER laboratory_reports_session_scope_insert
BEFORE INSERT ON laboratory_reports
WHEN NOT EXISTS (
  SELECT 1 FROM laboratory_sessions session
  WHERE session.id = NEW.session_id AND session.user_id = NEW.user_id
    AND (NEW.practical_revision_id IS NULL OR session.practical_revision_id = NEW.practical_revision_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Report owner and practical must match the laboratory session.');
END;

CREATE TRIGGER laboratory_reports_session_scope_update
BEFORE UPDATE OF session_id, user_id, practical_revision_id ON laboratory_reports
WHEN NOT EXISTS (
  SELECT 1 FROM laboratory_sessions session
  WHERE session.id = NEW.session_id AND session.user_id = NEW.user_id
    AND (NEW.practical_revision_id IS NULL OR session.practical_revision_id = NEW.practical_revision_id)
)
BEGIN
  SELECT RAISE(ABORT, 'Report owner and practical must match the laboratory session.');
END;

CREATE INDEX idx_teacher_lab_assignments_practical_revision
  ON teacher_lab_assignments(practical_revision_id, class_id);

CREATE INDEX idx_laboratory_sessions_practical_revision
  ON laboratory_sessions(practical_revision_id, user_id);
