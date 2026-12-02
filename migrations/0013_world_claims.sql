-- v2 overhaul step 19: EMP spikes and hunter zaps in the Wastes. One row per thing claimed per day.
-- kind 'emp' (key = zone) or 'zap' (key = hunter id). `at` is when it was claimed (ms).
CREATE TABLE IF NOT EXISTS world_claims (
  player_id TEXT NOT NULL,
  day INTEGER NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, day, kind, key)
);
CREATE INDEX IF NOT EXISTS world_claims_week ON world_claims (kind, at);
