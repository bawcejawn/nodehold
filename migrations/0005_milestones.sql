-- Nodehold v2 overhaul: one-time rewards (the opening defense, each Node Rank).
-- IF NOT EXISTS so the in-browser practice build can apply it to an old save.

CREATE TABLE IF NOT EXISTS milestones (
  player_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, key)
);
