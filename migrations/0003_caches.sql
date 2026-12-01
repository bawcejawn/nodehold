-- Nodehold v2 Phase 2: signal caches picked up by your scout.
-- IF NOT EXISTS so the in-browser practice build can apply it to an old save.

CREATE TABLE IF NOT EXISTS cache_pickups (
  player_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, period_id, x, y)
);
