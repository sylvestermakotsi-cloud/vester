ALTER TABLE ai_usage
ADD COLUMN fallback_used INTEGER NOT NULL DEFAULT 0;
CREATE TABLE ai_response_evaluations (
    id TEXT PRIMARY KEY,
    evaluator_user_id TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        subject TEXT NOT NULL DEFAULT '',
        education_level TEXT NOT NULL DEFAULT '',
        purpose TEXT NOT NULL DEFAULT '',
        prompt_hash TEXT NOT NULL,
        response_hash TEXT NOT NULL,
        grounded INTEGER,
        accuracy_status TEXT NOT NULL DEFAULT 'pending' CHECK(
            accuracy_status IN ('pending', 'pass', 'fail', 'needs_review')
        ),
        age_appropriateness_status TEXT NOT NULL DEFAULT 'pending' CHECK(
            age_appropriateness_status IN ('pending', 'pass', 'fail', 'needs_review')
        ),
        policy_status TEXT NOT NULL DEFAULT 'pending' CHECK(
            policy_status IN ('pending', 'pass', 'fail', 'needs_review')
        ),
        reviewer_notes TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        reviewed_at TEXT
);
CREATE INDEX idx_ai_response_evaluations_status ON ai_response_evaluations(created_at DESC, accuracy_status, policy_status);
CREATE TABLE curriculum_coverage_records (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    outcome_id TEXT NOT NULL REFERENCES curriculum_learning_outcomes(id) ON DELETE CASCADE,
    teaching_recorded INTEGER NOT NULL DEFAULT 0,
    assessment_recorded INTEGER NOT NULL DEFAULT 0,
    evidence_recorded INTEGER NOT NULL DEFAULT 0,
    source_id TEXT,
    coverage_status TEXT NOT NULL DEFAULT 'planned' CHECK(
        coverage_status IN (
            'planned',
            'taught',
            'assessed',
            'evidence_recorded',
            'complete'
        )
    ),
    recorded_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(class_id, outcome_id)
);
CREATE TABLE teacher_workload_snapshots (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    teacher_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_date TEXT NOT NULL,
    assigned_classes INTEGER NOT NULL DEFAULT 0,
    learners INTEGER NOT NULL DEFAULT 0,
    submissions_to_mark INTEGER NOT NULL DEFAULT 0,
    upcoming_sessions INTEGER NOT NULL DEFAULT 0,
    workload_score REAL NOT NULL DEFAULT 0,
    advisory_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(teacher_user_id, snapshot_date)
);
CREATE TABLE career_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    interests_json TEXT NOT NULL DEFAULT '[]',
    skills_json TEXT NOT NULL DEFAULT '[]',
    preferred_region TEXT NOT NULL DEFAULT '',
    career_goals_json TEXT NOT NULL DEFAULT '[]',
    availability TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE career_opportunities (
    id TEXT PRIMARY KEY,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    organization TEXT NOT NULL,
    opportunity_type TEXT NOT NULL CHECK(
        opportunity_type IN (
            'internship',
            'job',
            'scholarship',
            'programme',
            'volunteer'
        )
    ),
    location TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    source_name TEXT NOT NULL DEFAULT '',
    expires_at TEXT,
    verified_at TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(
        status IN ('draft', 'published', 'expired', 'withdrawn')
    ),
    created_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE learner_accessibility_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    high_contrast INTEGER NOT NULL DEFAULT 0,
    reduced_motion INTEGER NOT NULL DEFAULT 0,
    large_text INTEGER NOT NULL DEFAULT 0,
    screen_reader_mode INTEGER NOT NULL DEFAULT 0,
    captions_required INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE external_integrations (
    id TEXT PRIMARY KEY,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    integration_type TEXT NOT NULL CHECK(
        integration_type IN ('lti', 'sis', 'calendar', 'csv', 'webhook')
    ),
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(
        status IN ('draft', 'active', 'disabled', 'failed')
    ),
    configuration_json TEXT NOT NULL DEFAULT '{}',
    created_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE offline_content_bundles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN ('pending', 'ready', 'failed', 'expired')
    ),
    manifest_json TEXT NOT NULL DEFAULT '{}',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT
);
CREATE TABLE offline_content_bundle_items (
    id TEXT PRIMARY KEY,
    bundle_id TEXT NOT NULL REFERENCES offline_content_bundles(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    content_hash TEXT NOT NULL DEFAULT '',
    revision TEXT NOT NULL DEFAULT '1'
);
CREATE INDEX idx_offline_bundles_user ON offline_content_bundles(user_id, status, created_at DESC);
CREATE INDEX idx_offline_bundle_items_bundle ON offline_content_bundle_items(bundle_id, entity_type, entity_id);
CREATE INDEX idx_career_opportunities_status ON career_opportunities(status, expires_at);
CREATE INDEX idx_coverage_class ON curriculum_coverage_records(class_id, coverage_status);