-- Upgrades in progress: one row per building being built, finished when done_at passes.
CREATE TABLE IF NOT EXISTS builds (
  player_id TEXT NOT NULL,
  type TEXT NOT NULL,
  level INTEGER NOT NULL,
  done_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, type)
);
