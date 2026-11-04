-- AI Office schema v1 (Phase 0). Append-only migrations: never edit applied statements,
-- add new numbered migration files instead.

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agents (
  id           TEXT PRIMARY KEY,
  role         TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  persona      TEXT NOT NULL DEFAULT '',
  model        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'idle',
  config_json  TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  goal        TEXT NOT NULL DEFAULT '',
  pipeline    TEXT NOT NULL DEFAULT 'P3' CHECK (pipeline IN ('P1','P2','P3','P4')),
  priority    INTEGER NOT NULL DEFAULT 2,
  trust_level TEXT NOT NULL DEFAULT 'L1' CHECK (trust_level IN ('L0','L1','L2')),
  status      TEXT NOT NULL DEFAULT 'planning',
  workdir     TEXT,
  prd         TEXT,
  spec           TEXT,
  interview_json TEXT NOT NULL DEFAULT '[]',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS milestones (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id),
  title           TEXT NOT NULL,
  acceptance      TEXT NOT NULL DEFAULT '',
  depends_on_json TEXT NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'pending',
  position        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id             TEXT PRIMARY KEY,
  project_id     TEXT REFERENCES projects(id),
  milestone_id   TEXT REFERENCES milestones(id),
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  assignee_role  TEXT,
  priority       INTEGER NOT NULL DEFAULT 2,
  status         TEXT NOT NULL DEFAULT 'draft',
  retry_count    INTEGER NOT NULL DEFAULT 0,
  max_retries    INTEGER NOT NULL DEFAULT 3,
  acceptance     TEXT NOT NULL DEFAULT '',
  payload_json   TEXT NOT NULL DEFAULT '{}',
  blocked_reason TEXT,
  wake_condition TEXT,
  result_summary TEXT,
  qa_rejections  INTEGER NOT NULL DEFAULT 0,
  review_feedback TEXT,
  position       INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, priority, created_at);

CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  task_id       TEXT NOT NULL REFERENCES tasks(id),
  session_id    TEXT,
  model         TEXT,
  kind          TEXT NOT NULL DEFAULT 'work',
  status        TEXT NOT NULL DEFAULT 'running',
  started_at    TEXT NOT NULL,
  ended_at      TEXT,
  end_reason    TEXT,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd      REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_runs_task ON runs(task_id);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);

-- Append-only. Never UPDATE or DELETE rows here.
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  type         TEXT NOT NULL,
  task_id      TEXT,
  run_id       TEXT,
  project_id   TEXT,
  agent_role   TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_events_task ON events(task_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);

CREATE TABLE IF NOT EXISTS messages (
  id         TEXT PRIMARY KEY,
  ts         TEXT NOT NULL,
  channel    TEXT NOT NULL,
  from_role  TEXT NOT NULL,
  to_role    TEXT,
  task_id    TEXT,
  content    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  id         TEXT PRIMARY KEY,
  ts         TEXT NOT NULL,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'pending',
  decided_at TEXT,
  decision   TEXT,
  project_id TEXT,
  task_id    TEXT
);

CREATE TABLE IF NOT EXISTS artifacts (
  id         TEXT PRIMARY KEY,
  task_id    TEXT REFERENCES tasks(id),
  project_id TEXT,
  kind       TEXT NOT NULL,
  path       TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memories (
  id            TEXT PRIMARY KEY,
  owner         TEXT NOT NULL,
  tier          TEXT NOT NULL DEFAULT 'individual',
  content       TEXT NOT NULL,
  confidence    REAL NOT NULL DEFAULT 0.7,
  source_run_id TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TEXT NOT NULL,
  last_used_at  TEXT,
  expires_at    TEXT
);

CREATE TABLE IF NOT EXISTS ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ts            TEXT NOT NULL,
  run_id        TEXT,
  task_id       TEXT,
  model         TEXT,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd      REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS schedules (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  cron         TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  enabled      INTEGER NOT NULL DEFAULT 1
);
