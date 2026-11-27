ALTER TABLE institutions
ADD COLUMN student_chat_enabled INTEGER NOT NULL DEFAULT 1
CHECK (student_chat_enabled IN (0, 1));
