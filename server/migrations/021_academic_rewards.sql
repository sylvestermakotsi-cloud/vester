CREATE TABLE class_reward_programs (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL UNIQUE REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
    week_start_day INTEGER NOT NULL DEFAULT 1 CHECK(
        week_start_day BETWEEN 1 AND 7
    ),
    targets_json TEXT NOT NULL DEFAULT '{}',
    excellence_winner_count INTEGER NOT NULL DEFAULT 1 CHECK(
        excellence_winner_count BETWEEN 1 AND 20
    ),
    progress_winner_count INTEGER NOT NULL DEFAULT 1 CHECK(
        progress_winner_count BETWEEN 1 AND 20
    ),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE institution_reward_settings (
    institution_id TEXT PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
    ksh_per_coin_minor INTEGER CHECK(
        ksh_per_coin_minor IS NULL
        OR ksh_per_coin_minor > 0
    ),
    updated_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reward_periods (
    id TEXT PRIMARY KEY,
    program_id TEXT NOT NULL REFERENCES class_reward_programs(id) ON DELETE RESTRICT,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'collecting' CHECK(
        status IN (
            'collecting',
            'awaiting_approval',
            'approved',
            'rejected',
            'paid',
            'closed'
        )
    ),
    targets_snapshot_json TEXT NOT NULL DEFAULT '{}',
    targets_met INTEGER CHECK(
        targets_met IS NULL
        OR targets_met IN (0, 1)
    ),
    report_json TEXT NOT NULL DEFAULT '{}',
    coin_total INTEGER NOT NULL DEFAULT 0 CHECK(coin_total >= 0),
    equal_pool_coins INTEGER NOT NULL DEFAULT 0 CHECK(equal_pool_coins >= 0),
    excellence_pool_coins INTEGER NOT NULL DEFAULT 0 CHECK(excellence_pool_coins >= 0),
    progress_pool_coins INTEGER NOT NULL DEFAULT 0 CHECK(progress_pool_coins >= 0),
    retained_coins INTEGER NOT NULL DEFAULT 0 CHECK(retained_coins >= 0),
    calculated_at TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        reviewed_at TEXT,
        review_reason TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(class_id, period_start, period_end),
        CHECK(period_start < period_end)
);
CREATE TABLE reward_evidence (
    id TEXT PRIMARY KEY,
    period_id TEXT NOT NULL REFERENCES reward_periods(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    evidence_type TEXT NOT NULL CHECK(
        evidence_type IN (
            'active_reading_seconds',
            'lesson_complete',
            'revision_complete',
            'attendance_present',
            'attendance_absent',
            'participation_review'
        )
    ),
    value REAL NOT NULL DEFAULT 0 CHECK(value >= 0),
    source_ref TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN ('pending', 'verified', 'rejected', 'flagged')
    ),
    evidence_json TEXT NOT NULL DEFAULT '{}',
    recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(
            period_id,
            student_user_id,
            evidence_type,
            source_ref
        )
);
CREATE TABLE reward_student_scores (
    period_id TEXT NOT NULL REFERENCES reward_periods(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    indicators_json TEXT NOT NULL DEFAULT '{}',
    total_score INTEGER CHECK(
        total_score IS NULL
        OR total_score BETWEEN 0 AND 100
    ),
    previous_score INTEGER CHECK(
        previous_score IS NULL
        OR previous_score BETWEEN 0 AND 100
    ),
    improvement_score INTEGER,
    excellence_score INTEGER,
    evidence_coverage_weight INTEGER NOT NULL DEFAULT 0 CHECK(
        evidence_coverage_weight BETWEEN 0 AND 100
    ),
    evidence_complete INTEGER NOT NULL DEFAULT 0 CHECK(evidence_complete IN (0, 1)),
    flags_json TEXT NOT NULL DEFAULT '[]',
    calculated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(period_id, student_user_id)
);
CREATE TABLE class_reward_accounts (
    class_id TEXT PRIMARY KEY REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    available_coins INTEGER NOT NULL DEFAULT 0 CHECK(available_coins >= 0),
    reserved_coins INTEGER NOT NULL DEFAULT 0 CHECK(reserved_coins >= 0),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reward_ledger_entries (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    period_id TEXT REFERENCES reward_periods(id) ON DELETE
    SET NULL,
        student_user_id TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        entry_type TEXT NOT NULL CHECK(
            entry_type IN (
                'student_contribution',
                'institution_funding',
                'allocation_reserve',
                'allocation_release',
                'payout_completed',
                'correction'
            )
        ),
        delta_available INTEGER NOT NULL DEFAULT 0,
        delta_reserved INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK(
            status IN ('pending', 'confirmed', 'failed', 'reversed')
        ),
        idempotency_key TEXT NOT NULL UNIQUE,
        source_ref TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        recorded_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK(
            delta_available != 0
            OR delta_reserved != 0
        )
);
CREATE TABLE reward_contributions (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period_id TEXT NOT NULL REFERENCES reward_periods(id) ON DELETE CASCADE,
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    ksh_per_coin_minor INTEGER NOT NULL CHECK(ksh_per_coin_minor > 0),
    coin_units INTEGER NOT NULL CHECK(coin_units > 0),
    idempotency_key TEXT NOT NULL UNIQUE,
    payment_reference TEXT NOT NULL UNIQUE,
    provider_reference TEXT UNIQUE,
    phone_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN (
            'pending',
            'processing',
            'confirmed',
            'failed',
            'cancelled',
            'reversed'
        )
    ),
    raw_response_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT
);
CREATE TABLE reward_allocations (
    id TEXT PRIMARY KEY,
    period_id TEXT NOT NULL REFERENCES reward_periods(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    award_type TEXT NOT NULL CHECK(
        award_type IN (
            'equal_share',
            'academic_excellence',
            'academic_progress',
            'recognition'
        )
    ),
    coin_units INTEGER NOT NULL CHECK(coin_units > 0),
    status TEXT NOT NULL DEFAULT 'reserved' CHECK(
        status IN (
            'reserved',
            'payable',
            'pending_payment',
            'paid',
            'failed',
            'retained'
        )
    ),
    payment_reference TEXT,
    failure_reason TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at TEXT,
    UNIQUE(period_id, student_user_id, award_type)
);
CREATE TABLE reward_appeals (
    id TEXT PRIMARY KEY,
    period_id TEXT NOT NULL REFERENCES reward_periods(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    appeal_type TEXT NOT NULL CHECK(
        appeal_type IN (
            'reading',
            'attendance',
            'assessment',
            'participation',
            'other'
        )
    ),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK(
        status IN ('open', 'under_review', 'resolved', 'declined')
    ),
    resolution TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        reviewed_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_reward_programs_institution ON class_reward_programs(institution_id, active, class_id);
CREATE INDEX idx_reward_periods_due ON reward_periods(status, period_end);
CREATE INDEX idx_reward_evidence_student_type ON reward_evidence(
    period_id,
    student_user_id,
    evidence_type,
    status
);
CREATE INDEX idx_reward_ledger_class_date ON reward_ledger_entries(class_id, created_at);
CREATE INDEX idx_reward_contributions_period ON reward_contributions(period_id, status, student_user_id);
CREATE INDEX idx_reward_allocations_student ON reward_allocations(student_user_id, status, created_at);
CREATE INDEX idx_reward_appeals_period ON reward_appeals(period_id, status, created_at);