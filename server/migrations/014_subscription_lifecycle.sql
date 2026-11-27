CREATE TABLE subscription_entitlements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT REFERENCES subscription_plans(id),
  state TEXT NOT NULL CHECK(state IN ('TRIAL_PENDING', 'TRIAL_ACTIVE', 'TRIAL_EXPIRED', 'GRACE_PERIOD', 'ACTIVE', 'PAYMENT_PENDING', 'PAYMENT_FAILED', 'EXPIRED', 'SUSPENDED', 'CANCELLED')),
  trial_claim_key TEXT NOT NULL UNIQUE,
  trial_started_at TEXT,
  trial_ends_at TEXT,
  grace_ends_at TEXT,
  period_started_at TEXT,
  period_ends_at TEXT,
  auto_renew INTEGER NOT NULL DEFAULT 0,
  next_plan_id TEXT REFERENCES subscription_plans(id),
  last_payment_id TEXT REFERENCES payments(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE subscription_reminders (
  id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL REFERENCES subscription_entitlements(id) ON DELETE CASCADE,
  reminder_key TEXT NOT NULL,
  due_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(entitlement_id, reminder_key)
);

CREATE INDEX idx_subscription_entitlements_state ON subscription_entitlements(state, period_ends_at);

UPDATE subscription_plans SET name = 'VESTER FREE', amount_minor = 0, billing_period = 'monthly', entitlements_json = '{"ai_requests":20,"documents":3,"trial_days":30}' WHERE id = 'plan-free';
UPDATE subscription_plans SET name = 'VESTER BASIC', amount_minor = 10000, billing_period = 'monthly', entitlements_json = '{"ai_requests":200,"documents":25,"support":"standard"}' WHERE id = 'plan-basic';
UPDATE subscription_plans SET name = 'VESTER PREMIUM', amount_minor = 15000, billing_period = 'monthly', entitlements_json = '{"ai_requests":600,"documents":75,"support":"priority","advanced_resources":true}' WHERE id = 'plan-pro';
UPDATE subscription_plans SET name = 'VESTER ULTIMATE', amount_minor = 20000, billing_period = 'monthly', entitlements_json = '{"ai_requests":1500,"documents":200,"support":"priority","advanced_resources":true,"examination_tools":true}' WHERE id = 'plan-institutional';
