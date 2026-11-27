CREATE TABLE fee_categories (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  minimum_payment_minor INTEGER NOT NULL DEFAULT 1 CHECK(minimum_payment_minor > 0),
  maximum_payment_minor INTEGER NOT NULL CHECK(maximum_payment_minor >= minimum_payment_minor),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, name)
);

CREATE TABLE student_fee_accounts (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fee_category_id TEXT NOT NULL REFERENCES fee_categories(id) ON DELETE CASCADE,
  assessed_minor INTEGER NOT NULL DEFAULT 0 CHECK(assessed_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0 CHECK(paid_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  due_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, student_id, fee_category_id)
);

CREATE TABLE billing_payments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fee_account_id TEXT NOT NULL REFERENCES student_fee_accounts(id) ON DELETE CASCADE,
  fee_category_id TEXT NOT NULL REFERENCES fee_categories(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('daraja_mpesa', 'bank_transfer', 'card')),
  idempotency_key TEXT NOT NULL UNIQUE,
  payment_reference TEXT NOT NULL UNIQUE,
  provider_reference TEXT UNIQUE,
  phone_number TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  status TEXT NOT NULL CHECK(status IN ('pending', 'processing', 'successful', 'failed', 'cancelled', 'expired', 'reversed')),
  raw_response_json TEXT NOT NULL DEFAULT '{}',
  failure_reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE TABLE billing_payment_events (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES billing_payments(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_digest TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE billing_payment_plans (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fee_account_id TEXT NOT NULL REFERENCES student_fee_accounts(id) ON DELETE CASCADE,
  instalment_minor INTEGER NOT NULL CHECK(instalment_minor > 0),
  frequency TEXT NOT NULL CHECK(frequency IN ('weekly', 'monthly', 'termly')),
  next_due_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active', 'paused', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE billing_receipts (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL UNIQUE REFERENCES billing_payments(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL UNIQUE,
  generated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_fee_accounts_student ON student_fee_accounts(student_id, institution_id);
CREATE INDEX idx_billing_payments_student ON billing_payments(student_id, created_at DESC);
CREATE INDEX idx_billing_payments_institution ON billing_payments(institution_id, created_at DESC);

INSERT OR IGNORE INTO fee_categories (id, institution_id, name, description, amount_minor, minimum_payment_minor, maximum_payment_minor)
VALUES
  ('default-tuition', 'default-tutor-community', 'Tuition fees', 'Term tuition and learning services', 5000000, 1000, 5000000),
  ('default-registration', 'default-tutor-community', 'Registration fee', 'Registration and onboarding', 1000000, 1000, 1000000);

INSERT OR IGNORE INTO student_fee_accounts (id, institution_id, student_id, fee_category_id, assessed_minor, currency)
SELECT 'account-' || u.id || '-' || f.id, f.institution_id, u.id, f.id, f.amount_minor, f.currency
FROM users u CROSS JOIN fee_categories f
JOIN institution_memberships m ON m.user_id = u.id AND m.institution_id = f.institution_id
WHERE m.role = 'student';
