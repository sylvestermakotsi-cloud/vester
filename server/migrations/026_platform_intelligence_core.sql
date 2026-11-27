ALTER TABLE payments
ADD COLUMN phone_number TEXT NOT NULL DEFAULT '';
CREATE TABLE curricula (
    id TEXT PRIMARY KEY,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    country_code TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    framework_type TEXT NOT NULL DEFAULT 'national',
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'active', 'archived')),
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(institution_id, code)
);
CREATE TABLE learning_areas (
    id TEXT PRIMARY KEY,
    curriculum_id TEXT NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(curriculum_id, code)
);
CREATE TABLE curriculum_strands (
    id TEXT PRIMARY KEY,
    learning_area_id TEXT NOT NULL REFERENCES learning_areas(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(learning_area_id, code)
);
CREATE TABLE curriculum_sub_strands (
    id TEXT PRIMARY KEY,
    strand_id TEXT NOT NULL REFERENCES curriculum_strands(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(strand_id, code)
);
CREATE TABLE curriculum_learning_outcomes (
    id TEXT PRIMARY KEY,
    sub_strand_id TEXT NOT NULL REFERENCES curriculum_sub_strands(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    grade_band TEXT NOT NULL DEFAULT '',
    age_band TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(sub_strand_id, code)
);
CREATE TABLE curriculum_competencies (
    id TEXT PRIMARY KEY,
    curriculum_id TEXT NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    UNIQUE(curriculum_id, code)
);
CREATE TABLE outcome_competencies (
    outcome_id TEXT NOT NULL REFERENCES curriculum_learning_outcomes(id) ON DELETE CASCADE,
    competency_id TEXT NOT NULL REFERENCES curriculum_competencies(id) ON DELETE CASCADE,
    PRIMARY KEY(outcome_id, competency_id)
);
CREATE TABLE curriculum_mappings (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    curriculum_id TEXT NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE,
    learning_area_id TEXT REFERENCES learning_areas(id) ON DELETE CASCADE,
    strand_id TEXT REFERENCES curriculum_strands(id) ON DELETE CASCADE,
    sub_strand_id TEXT REFERENCES curriculum_sub_strands(id) ON DELETE CASCADE,
    outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE CASCADE,
    academic_course_id TEXT REFERENCES academic_courses(id) ON DELETE CASCADE,
    academic_unit_id TEXT REFERENCES academic_units(id) ON DELETE CASCADE,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(
        institution_id,
        curriculum_id,
        outcome_id,
        subject_id
    )
);
CREATE TABLE learner_evidence (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE,
    outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE
    SET NULL,
        competency_id TEXT REFERENCES curriculum_competencies(id) ON DELETE
    SET NULL,
        evidence_type TEXT NOT NULL CHECK(
            evidence_type IN (
                'assessment',
                'observation',
                'project',
                'portfolio',
                'practical',
                'attendance',
                'teacher_comment',
                'self_reflection'
            )
        ),
        evidence_status TEXT NOT NULL DEFAULT 'recorded' CHECK(
            evidence_status IN ('recorded', 'verified', 'appealed', 'superseded')
        ),
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        source_id TEXT,
        score REAL,
        max_score REAL,
        confidence REAL,
        recorded_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        verified_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        verified_at TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_learner_evidence_user_outcome ON learner_evidence(user_id, outcome_id, evidence_status);
CREATE INDEX idx_learner_evidence_user_competency ON learner_evidence(user_id, competency_id, evidence_status);
CREATE TABLE learner_digital_twin (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    knowledge_state_json TEXT NOT NULL DEFAULT '{}',
    competencies_json TEXT NOT NULL DEFAULT '{}',
    misconceptions_json TEXT NOT NULL DEFAULT '[]',
    learning_patterns_json TEXT NOT NULL DEFAULT '{}',
    strengths_json TEXT NOT NULL DEFAULT '[]',
    risks_json TEXT NOT NULL DEFAULT '[]',
    goals_json TEXT NOT NULL DEFAULT '[]',
    evidence_revision INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE learner_memory_entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    memory_type TEXT NOT NULL CHECK(
        memory_type IN (
            'preference',
            'goal',
            'misconception',
            'lesson',
            'assessment',
            'project',
            'context'
        )
    ),
    content TEXT NOT NULL,
    source_type TEXT,
    source_id TEXT,
    confidence REAL NOT NULL DEFAULT 1.0,
    active INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_learner_memory_active ON learner_memory_entries(user_id, memory_type, active, updated_at);
CREATE TABLE autonomous_academic_tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    task_type TEXT NOT NULL CHECK(
        task_type IN (
            'study_plan',
            'revision',
            'assignment',
            'deadline_reminder',
            'goal',
            'recommendation'
        )
    ),
    title TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN (
            'pending',
            'approved',
            'scheduled',
            'completed',
            'cancelled',
            'failed'
        )
    ),
    scheduled_at TEXT,
    completed_at TEXT,
    created_by TEXT NOT NULL DEFAULT 'agent' CHECK(
        created_by IN ('agent', 'user', 'teacher', 'guardian')
    ),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE platform_sync_outbox (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    payload_json TEXT NOT NULL,
    base_revision TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN ('pending', 'applied', 'conflict', 'rejected')
    ),
    server_revision TEXT,
    conflict_json TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_platform_sync_pending ON platform_sync_outbox(user_id, device_id, status, created_at);
INSERT
    OR IGNORE INTO curricula (
        id,
        country_code,
        code,
        name,
        framework_type,
        status,
        metadata_json
    )
VALUES (
        'kenya-cbe-curriculum',
        'KE',
        'KENYA-CBE',
        'Kenya Competency-Based Education',
        'national',
        'active',
        '{"gradeBands":"pre-primary,lower-primary,upper-primary,junior-school,senior-school","language":"en","localizedLanguages":["en","sw"]}'
    );
INSERT
    OR IGNORE INTO learning_areas (
        id,
        curriculum_id,
        code,
        name,
        description,
        sort_order
    )
VALUES (
        'cbe-mathematics',
        'kenya-cbe-curriculum',
        'MAT',
        'Mathematics',
        'Numeracy, geometry, measurement and data literacy.',
        10
    ),
    (
        'cbe-english',
        'kenya-cbe-curriculum',
        'ENG',
        'English',
        'Listening, speaking, reading and writing competencies.',
        20
    ),
    (
        'cbe-sciences',
        'kenya-cbe-curriculum',
        'SCI',
        'Science and Technology',
        'Scientific inquiry, technology and practical application.',
        30
    );