-- <!-- Code by Twin Lakes Web Co. -->
CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('beginner','intermediate','advanced','expert')),
  bpm INTEGER NOT NULL CHECK(bpm BETWEEN 40 AND 240),
  score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
  average_deviation REAL NOT NULL CHECK(average_deviation >= 0),
  scoring_version INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_board ON attempts(mode,bpm,scoring_version,created_at,player,score DESC);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_expiry ON rate_limits(expires_at);
