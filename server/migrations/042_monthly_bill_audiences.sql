CREATE TABLE monthly_bills_v2 (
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
  audience_type TEXT NOT NULL DEFAULT 'school' CHECK(audience_type IN ('school', 'individual')),
  target_student_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  CHECK((audience_type = 'school' AND target_student_user_id IS NULL)
    OR (audience_type = 'individual' AND target_student_user_id IS NOT NULL))
);

INSERT INTO monthly_bills_v2 (
  id, institution_id, billing_month, title, description, amount_minor, currency,
  due_at, status, created_by, created_at, posted_at, audience_type, target_student_user_id
)
SELECT id, institution_id, billing_month, title, description, amount_minor, currency,
  due_at, status, created_by, created_at, posted_at, 'school', NULL
FROM monthly_bills;

CREATE TABLE monthly_bill_students_v2 (
  monthly_bill_id TEXT NOT NULL REFERENCES monthly_bills_v2(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fee_account_id TEXT NOT NULL UNIQUE REFERENCES student_fee_accounts(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(monthly_bill_id, student_user_id)
);

INSERT INTO monthly_bill_students_v2 (monthly_bill_id, student_user_id, fee_account_id, created_at)
SELECT monthly_bill_id, student_user_id, fee_account_id, created_at
FROM monthly_bill_students;

DROP TABLE monthly_bill_students;
DROP TABLE monthly_bills;

ALTER TABLE monthly_bills_v2 RENAME TO monthly_bills;
ALTER TABLE monthly_bill_students_v2 RENAME TO monthly_bill_students;

CREATE INDEX idx_monthly_bills_institution_month ON monthly_bills(institution_id, billing_month DESC);
CREATE UNIQUE INDEX idx_monthly_bills_school_month
  ON monthly_bills(institution_id, billing_month)
  WHERE audience_type = 'school';
CREATE INDEX idx_monthly_bill_students_student ON monthly_bill_students(student_user_id, monthly_bill_id);
