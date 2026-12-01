-- v2 overhaul step 4: node mods picked at each building level.
CREATE TABLE IF NOT EXISTS mods (
  player_id TEXT NOT NULL,
  building TEXT NOT NULL,
  level INTEGER NOT NULL,
  choice INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, building, level)
);
