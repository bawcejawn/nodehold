-- Launch prep: where the server last saw you in the Wastes (a pickup or a catch), so a pickup
-- that is too far to have walked to in time is refused.
CREATE TABLE IF NOT EXISTS world_pos (
  player_id TEXT PRIMARY KEY,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  at INTEGER NOT NULL
);
