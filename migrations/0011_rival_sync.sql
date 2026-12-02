-- v2 overhaul step 16: rival crews raid you on a schedule. The last time slot already handled per player.
CREATE TABLE IF NOT EXISTS rival_sync (
  player_id TEXT PRIMARY KEY,
  slot INTEGER NOT NULL
);
