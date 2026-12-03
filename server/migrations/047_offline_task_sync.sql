CREATE TABLE task_sync_revisions (
    task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK(revision > 0)
);

CREATE INDEX idx_task_sync_revisions_user
ON task_sync_revisions(user_id, task_id);

CREATE INDEX idx_platform_sync_user_recent
ON platform_sync_outbox(user_id, created_at DESC);
