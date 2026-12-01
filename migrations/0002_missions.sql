-- Nodehold v2 Phase 1: daily missions and the training drill.
-- IF NOT EXISTS so the in-browser practice build can apply it to an old save.

CREATE TABLE IF NOT EXISTS daily_progress (
  player_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  upgrades INTEGER NOT NULL DEFAULT 0,
  moves INTEGER NOT NULL DEFAULT 0,
  scouted INTEGER NOT NULL DEFAULT 0,
  raids INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  counter_wins INTEGER NOT NULL DEFAULT 0,
  claimed_mask INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, period_id)
);

CREATE TABLE IF NOT EXISTS tutorial (
  player_id TEXT PRIMARY KEY,
  drill_won_at INTEGER NOT NULL DEFAULT 0
);
