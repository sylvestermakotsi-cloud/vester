ALTER TABLE ai_usage
ADD COLUMN latency_ms INTEGER;
ALTER TABLE ai_usage
ADD COLUMN estimated_cost_micros INTEGER;
ALTER TABLE ai_usage
ADD COLUMN pricing_version TEXT;
CREATE TABLE ai_request_failures (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE
    SET NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        purpose TEXT NOT NULL,
        error_code TEXT NOT NULL DEFAULT '',
        error_status INTEGER,
        latency_ms INTEGER NOT NULL CHECK(latency_ms >= 0),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ai_request_failures_date ON ai_request_failures(created_at DESC);
DROP TRIGGER learner_error_pattern_reviews_immutable_delete;
CREATE TRIGGER learner_error_pattern_reviews_immutable_delete BEFORE DELETE ON learner_error_pattern_reviews
WHEN EXISTS (
    SELECT 1
    FROM learner_error_patterns pattern
    WHERE pattern.id = OLD.pattern_id
        AND pattern.user_id = OLD.user_id
) BEGIN
SELECT RAISE(
        ABORT,
        'learner error pattern reviews are immutable'
    );
END;