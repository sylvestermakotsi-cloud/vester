ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active' CHECK(account_status IN ('active', 'suspended'));

CREATE INDEX idx_users_account_status ON users(account_status);

CREATE TABLE platform_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO platform_settings (setting_key, setting_value) VALUES
  ('ai_model', 'gpt-4o-mini'),
  ('academic_defaults', 'Use the learner''s assigned education level and institution context.'),
  ('examination_rules', 'Assessments require clear instructions, bounded attempts and recorded outcomes.'),
  ('platform_policy', 'Protect learner privacy and enforce institution-scoped access.');
