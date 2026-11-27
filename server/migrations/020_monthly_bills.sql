CREATE TABLE monthly_bills (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    billing_month TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    currency TEXT NOT NULL DEFAULT 'KES',
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'posted', 'cancelled')),
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    posted_at TEXT,
    UNIQUE(institution_id, billing_month)
);
CREATE TABLE monthly_bill_students (
    monthly_bill_id TEXT NOT NULL REFERENCES monthly_bills(id) ON DELETE CASCADE,
    student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fee_account_id TEXT NOT NULL UNIQUE REFERENCES student_fee_accounts(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(monthly_bill_id, student_user_id)
);
CREATE INDEX idx_monthly_bills_institution_month ON monthly_bills(institution_id, billing_month DESC);
CREATE INDEX idx_monthly_bill_students_student ON monthly_bill_students(student_user_id, monthly_bill_id);