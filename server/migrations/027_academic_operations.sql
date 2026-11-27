CREATE TABLE attendance_sessions (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    session_date TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT 'Class attendance',
    opened_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    closed_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id, session_date)
);
CREATE TABLE attendance_records (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(
        status IN ('present', 'absent', 'late', 'excused')
    ),
    recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    evidence_note TEXT NOT NULL DEFAULT '',
    UNIQUE(session_id, student_user_id)
);
CREATE TABLE assignments (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    academic_unit_id TEXT REFERENCES academic_units(id) ON DELETE
    SET NULL,
        outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE
    SET NULL,
        title TEXT NOT NULL,
        instructions TEXT NOT NULL DEFAULT '',
        assignment_type TEXT NOT NULL DEFAULT 'written' CHECK(
            assignment_type IN (
                'written',
                'practical',
                'project',
                'presentation',
                'portfolio'
            )
        ),
        due_at TEXT,
        max_score REAL NOT NULL DEFAULT 100,
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'published' CHECK(
            status IN ('draft', 'published', 'closed', 'archived')
        ),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE assignment_submissions (
    id TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL DEFAULT '',
    document_id TEXT REFERENCES documents(id) ON DELETE
    SET NULL,
        submitted_at TEXT,
        score REAL,
        feedback TEXT NOT NULL DEFAULT '',
        marked_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        marked_at TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(
            status IN (
                'draft',
                'submitted',
                'returned',
                'marked',
                'late'
            )
        ),
        UNIQUE(assignment_id, student_user_id)
);
CREATE TABLE learner_portfolios (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE
    SET NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        document_id TEXT REFERENCES documents(id) ON DELETE
    SET NULL,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(
            status IN (
                'draft',
                'submitted',
                'verified',
                'needs_revision'
            )
        ),
        reflection TEXT NOT NULL DEFAULT '',
        submitted_at TEXT,
        verified_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        verified_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_attendance_session ON attendance_records(session_id, student_user_id);
CREATE INDEX idx_assignments_class_due ON assignments(class_id, due_at, status);
CREATE INDEX idx_assignment_submissions_student ON assignment_submissions(student_user_id, assignment_id, status);
CREATE INDEX idx_learner_portfolios_user ON learner_portfolios(user_id, status, updated_at);