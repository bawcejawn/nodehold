-- Base layouts: where each player placed their Walls and Turrets.
CREATE TABLE IF NOT EXISTS layouts (
  player_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  at INTEGER NOT NULL
);
