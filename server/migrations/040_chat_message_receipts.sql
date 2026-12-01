CREATE TABLE chat_message_receipts (
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delivered_at TEXT,
  read_at TEXT,
  PRIMARY KEY(message_id, user_id)
);

INSERT INTO chat_message_receipts (message_id, user_id, delivered_at, read_at)
SELECT message.id, member.user_id,
  CASE WHEN julianday(message.created_at) <= julianday(member.last_read_at) THEN message.created_at ELSE NULL END,
  CASE WHEN julianday(message.created_at) <= julianday(member.last_read_at) THEN member.last_read_at ELSE NULL END
FROM chat_messages message
JOIN chat_room_members member ON member.room_id = message.room_id
WHERE member.user_id != message.sender_id
  AND julianday(message.created_at) >= julianday(member.joined_at);

CREATE INDEX idx_chat_message_receipts_user_read
  ON chat_message_receipts(user_id, read_at, message_id);
