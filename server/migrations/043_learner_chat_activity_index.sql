CREATE INDEX idx_chat_messages_sender_date
  ON chat_messages(sender_id, created_at);
