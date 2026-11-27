ALTER TABLE notifications ADD COLUMN resource_id TEXT;
CREATE INDEX idx_notifications_resource_unread ON notifications(user_id, resource_id, read_at);

CREATE TABLE chat_rooms (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  room_type TEXT NOT NULL CHECK(room_type IN ('direct', 'group')),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE chat_room_members (
  room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(room_id, user_id)
);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE chat_attachments (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL UNIQUE REFERENCES chat_messages(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  byte_size INTEGER NOT NULL CHECK(byte_size > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE chat_active_calls (
  room_id TEXT PRIMARY KEY REFERENCES chat_rooms(id) ON DELETE CASCADE,
  started_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE chat_call_participants (
  room_id TEXT NOT NULL REFERENCES chat_active_calls(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(room_id, user_id)
);

CREATE TABLE chat_call_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES chat_active_calls(room_id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  signal_type TEXT NOT NULL CHECK(signal_type IN ('offer', 'answer', 'candidate', 'hangup')),
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_chat_room_members_user ON chat_room_members(user_id, room_id);
CREATE INDEX idx_chat_messages_room_date ON chat_messages(room_id, created_at);
CREATE INDEX idx_chat_attachments_room ON chat_attachments(room_id, created_at);
CREATE INDEX idx_chat_call_participants_seen ON chat_call_participants(room_id, last_seen_at);
CREATE INDEX idx_chat_call_signals_target ON chat_call_signals(room_id, target_id, id);
