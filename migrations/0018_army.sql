-- Trained troops and the training line. A missing row means the starter army.
CREATE TABLE IF NOT EXISTS army (
  player_id TEXT PRIMARY KEY,
  strike INTEGER NOT NULL DEFAULT 0,
  siege INTEGER NOT NULL DEFAULT 0,
  swarm INTEGER NOT NULL DEFAULT 0,
  queue TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL DEFAULT 0
);
