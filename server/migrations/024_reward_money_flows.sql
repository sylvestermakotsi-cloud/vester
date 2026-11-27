CREATE TABLE class_reward_deposits (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE CASCADE,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    depositor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    ksh_per_coin_minor INTEGER NOT NULL CHECK(ksh_per_coin_minor > 0),
    coin_units INTEGER NOT NULL CHECK(coin_units > 0),
    idempotency_key TEXT NOT NULL UNIQUE,
    payment_reference TEXT NOT NULL UNIQUE,
    provider_reference TEXT UNIQUE,
    phone_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(
        status IN ('pending', 'processing', 'confirmed', 'failed')
    ),
    raw_response_json TEXT NOT NULL DEFAULT '{}',
    failure_reason TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT
);

CREATE TABLE reward_payout_requests (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES institution_classes(id) ON DELETE RESTRICT,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    coin_units INTEGER NOT NULL CHECK(coin_units > 0),
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    ksh_per_coin_minor INTEGER NOT NULL CHECK(ksh_per_coin_minor > 0),
    phone_number TEXT NOT NULL,
    payment_reference TEXT NOT NULL UNIQUE,
    idempotency_key TEXT NOT NULL UNIQUE,
    provider_reference TEXT UNIQUE,
    conversation_id TEXT UNIQUE,
    originator_conversation_id TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending_review' CHECK(
        status IN ('pending_review', 'processing', 'paid', 'rejected', 'failed')
    ),
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    review_reason TEXT,
    raw_response_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT
);

CREATE TABLE reward_payout_allocations (
    request_id TEXT NOT NULL REFERENCES reward_payout_requests(id) ON DELETE CASCADE,
    allocation_id TEXT NOT NULL REFERENCES reward_allocations(id) ON DELETE RESTRICT,
    coin_units INTEGER NOT NULL CHECK(coin_units > 0),
    PRIMARY KEY(request_id, allocation_id)
);

CREATE INDEX idx_reward_deposits_class_status ON class_reward_deposits(class_id, status, created_at);
CREATE INDEX idx_reward_payout_requests_review ON reward_payout_requests(status, institution_id, created_at);
CREATE INDEX idx_reward_payout_requests_student ON reward_payout_requests(student_user_id, created_at DESC);
CREATE INDEX idx_reward_payout_allocations_allocation ON reward_payout_allocations(allocation_id, request_id);

UPDATE reward_allocations
SET status = 'payable'
WHERE status = 'reserved'
  AND period_id IN (SELECT id FROM reward_periods WHERE status = 'approved');
