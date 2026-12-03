CREATE TABLE payment_callback_events (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_digest TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_payment_callback_events_payment
  ON payment_callback_events(payment_id, created_at DESC);

CREATE TRIGGER payment_callback_events_no_update
BEFORE UPDATE ON payment_callback_events
BEGIN
  SELECT RAISE(ABORT, 'Payment callback events are append-only.');
END;

CREATE TRIGGER payment_callback_events_no_delete
BEFORE DELETE ON payment_callback_events
WHEN EXISTS (
  SELECT 1 FROM payments WHERE id = OLD.payment_id
)
BEGIN
  SELECT RAISE(ABORT, 'Payment callback events are append-only.');
END;
