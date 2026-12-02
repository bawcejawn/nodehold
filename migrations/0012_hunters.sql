-- v2 overhaul step 17: Glitch hunters in the Wastes. When a hunter last caught each player (for the cooldown).
CREATE TABLE IF NOT EXISTS hunter_hits (
  player_id TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
