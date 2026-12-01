-- v2 overhaul step 3: the Fork Wastes campaign and its energy.
CREATE TABLE IF NOT EXISTS campaign_progress (
  player_id TEXT NOT NULL,
  stage INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, stage)
);

CREATE TABLE IF NOT EXISTS campaign_energy (
  player_id TEXT PRIMARY KEY,
  energy INTEGER NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS world_shards (
  player_id TEXT NOT NULL,
  period_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  PRIMARY KEY (player_id, period_id, idx)
);
