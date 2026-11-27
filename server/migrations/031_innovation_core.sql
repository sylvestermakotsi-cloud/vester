CREATE TABLE IF NOT EXISTS knowledge_nodes (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  curriculum_id TEXT REFERENCES curricula(id) ON DELETE CASCADE,
  node_type TEXT NOT NULL CHECK(node_type IN ('topic','skill','outcome','competency','standard','course','unit','occupation')),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id, node_type, code)
);

CREATE TABLE IF NOT EXISTS knowledge_edges (
  id TEXT PRIMARY KEY,
  from_node_id TEXT NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  edge_type TEXT NOT NULL CHECK(edge_type IN ('prerequisite','supports','contains','maps_to','develops','assesses')),
  weight REAL NOT NULL DEFAULT 1 CHECK(weight BETWEEN 0 AND 1),
  evidence_source TEXT NOT NULL DEFAULT 'institution',
  active INTEGER NOT NULL DEFAULT 1,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(from_node_id,to_node_id,edge_type)
);

CREATE TABLE IF NOT EXISTS prediction_estimates (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prediction_type TEXT NOT NULL,
  estimate_label TEXT NOT NULL,
  estimate_json TEXT NOT NULL DEFAULT '{}',
  confidence REAL CHECK(confidence IS NULL OR confidence BETWEEN 0 AND 1),
  evidence_revision INTEGER NOT NULL DEFAULT 0,
  model_id TEXT NOT NULL DEFAULT '',
  model_version TEXT NOT NULL DEFAULT '',
  valid_until TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_prediction_estimates_learner
  ON prediction_estimates(institution_id,user_id,prediction_type,created_at);

CREATE TABLE IF NOT EXISTS agent_permissions (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  scope_json TEXT NOT NULL DEFAULT '{}',
  granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT,
  revoked_at TEXT,
  UNIQUE(user_id,permission_key,institution_id)
);

CREATE TABLE IF NOT EXISTS agent_action_requests (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  requester_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  preview_json TEXT NOT NULL DEFAULT '{}',
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','executed','failed','cancelled','expired')),
  consequential INTEGER NOT NULL DEFAULT 1,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  executed_at TEXT,
  failure_reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(institution_id,idempotency_key)
);

CREATE TABLE IF NOT EXISTS laboratory_definitions (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  discipline TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  engine_key TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(discipline,code,version)
);

CREATE TABLE IF NOT EXISTS laboratory_sessions (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  laboratory_definition_id TEXT NOT NULL REFERENCES laboratory_definitions(id) ON DELETE CASCADE,
  unit_offering_id TEXT REFERENCES unit_offerings(id) ON DELETE SET NULL,
  outcome_id TEXT REFERENCES curriculum_learning_outcomes(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','paused','submitted','verified','archived')),
  parameters_json TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS laboratory_measurements (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  measurement_type TEXT NOT NULL,
  value_json TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source TEXT NOT NULL DEFAULT 'student' CHECK(source IN ('student','instrument','simulation','teacher'))
);

CREATE TABLE IF NOT EXISTS laboratory_evidence (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES laboratory_sessions(id) ON DELETE CASCADE,
  learner_evidence_id TEXT REFERENCES learner_evidence(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  observation TEXT NOT NULL DEFAULT '',
  conclusion TEXT NOT NULL DEFAULT '',
  evidence_status TEXT NOT NULL DEFAULT 'recorded' CHECK(evidence_status IN ('recorded','verified','rejected','superseded')),
  recorded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
