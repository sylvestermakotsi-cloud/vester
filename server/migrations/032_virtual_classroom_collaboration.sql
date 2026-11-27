ALTER TABLE chat_rooms ADD COLUMN ai_enabled INTEGER NOT NULL DEFAULT 0;

INSERT OR IGNORE INTO users
  (id,email,password_hash,display_name,tutor_name,personality,teaching_mode,account_status,education_sector,institution_type)
VALUES
  ('vester-ai','vester-ai@system.local','*virtual-ai-account*','Vester AI','Vester','Encouraging','Adaptive lecturer','active','independent','independent');

CREATE TABLE virtual_classroom_sessions (
  id TEXT PRIMARY KEY,
  online_class_id TEXT REFERENCES institution_online_classes(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live' CHECK(status IN ('draft','live','paused','ended','archived')),
  mode TEXT NOT NULL DEFAULT 'interactive' CHECK(mode IN ('lecture','interactive','seminar','assessment','project')),
  ai_teaching_enabled INTEGER NOT NULL DEFAULT 1,
  recording_mode TEXT NOT NULL DEFAULT 'none' CHECK(recording_mode IN ('none','events','snapshot','consented_recording')),
  consent_required INTEGER NOT NULL DEFAULT 1,
  started_at TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE classroom_participants (
  classroom_id TEXT NOT NULL REFERENCES virtual_classroom_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  participant_role TEXT NOT NULL CHECK(participant_role IN ('host','co_host','presenter','learner','observer','ai')),
  joined_at TEXT,
  left_at TEXT,
  hand_raised INTEGER NOT NULL DEFAULT 0,
  presence_state TEXT NOT NULL DEFAULT 'invited' CHECK(presence_state IN ('invited','joined','away','left','removed')),
  muted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(classroom_id,user_id)
);

CREATE TABLE whiteboard_pages (
  id TEXT PRIMARY KEY,
  classroom_id TEXT NOT NULL REFERENCES virtual_classroom_sessions(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK(page_number > 0),
  title TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL DEFAULT '{"version":1,"elements":[]}',
  revision INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(classroom_id,page_number)
);

CREATE TABLE whiteboard_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  classroom_id TEXT NOT NULL REFERENCES virtual_classroom_sessions(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES whiteboard_pages(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('add','update','delete','clear','page','pointer','lock','unlock')),
  element_id TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_whiteboard_events_room_revision ON whiteboard_events(classroom_id,page_id,id);

CREATE TABLE institution_collaboration_requests (
  id TEXT PRIMARY KEY,
  requester_institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  target_institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  collaboration_type TEXT NOT NULL DEFAULT 'project' CHECK(collaboration_type IN ('project','course','research','exchange','event','resource','competition')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','negotiating','accepted','declined','cancelled','completed','expired')),
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at TEXT,
  responded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  expires_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(requester_institution_id != target_institution_id)
);

CREATE TABLE cross_institution_projects (
  id TEXT PRIMARY KEY,
  collaboration_request_id TEXT NOT NULL UNIQUE REFERENCES institution_collaboration_requests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planning' CHECK(status IN ('planning','active','paused','completed','cancelled')),
  starts_at TEXT,
  ends_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cross_institution_project_members (
  project_id TEXT NOT NULL REFERENCES cross_institution_projects(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'contributor' CHECK(role IN ('lead','coordinator','contributor','reviewer','observer')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','active','left','removed')),
  joined_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(project_id,user_id)
);

CREATE TABLE cross_institution_project_milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cross_institution_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','active','submitted','approved','completed','blocked','cancelled')),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_collaboration_requests_target ON institution_collaboration_requests(target_institution_id,status,created_at);
CREATE INDEX idx_collaboration_requests_requester ON institution_collaboration_requests(requester_institution_id,status,created_at);
CREATE INDEX idx_project_members_user ON cross_institution_project_members(user_id,project_id);
