CREATE TABLE subscription_trial_claims (
  claim_key TEXT PRIMARY KEY,
  original_user_id TEXT,
  claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO subscription_trial_claims (claim_key, original_user_id, claimed_at)
SELECT trial_claim_key, user_id, created_at
FROM subscription_entitlements;
