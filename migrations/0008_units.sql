-- v2 overhaul step 5: units found in the Wastes.
CREATE TABLE IF NOT EXISTS units (
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  level INTEGER NOT NULL,
  copies INTEGER NOT NULL,
  equipped INTEGER NOT NULL,
  PRIMARY KEY (player_id, kind)
);

CREATE TABLE IF NOT EXISTS stray_pickups (
  player_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  PRIMARY KEY (player_id, period_id, idx)
);
