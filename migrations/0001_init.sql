-- Nodehold v1 schema (NODEHOLD_OUTLINE.md section 8.1).
-- Times are stored as integer milliseconds since the Unix epoch (server time).

CREATE TABLE players (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  guest_key_hash TEXT,
  koinos_address TEXT UNIQUE,
  sector_id INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  core INTEGER NOT NULL DEFAULT 200,
  pulse INTEGER NOT NULL DEFAULT 100,
  season_pulse INTEGER NOT NULL DEFAULT 0,
  season_id TEXT NOT NULL DEFAULT 'preseason',
  core_updated_at INTEGER NOT NULL,
  pulse_updated_at INTEGER NOT NULL,
  node_core_lvl INTEGER NOT NULL DEFAULT 1,
  generator_lvl INTEGER NOT NULL DEFAULT 1,
  vault_lvl INTEGER NOT NULL DEFAULT 1,
  walls_lvl INTEGER NOT NULL DEFAULT 1,
  turrets_lvl INTEGER NOT NULL DEFAULT 1,
  raid_camp_lvl INTEGER NOT NULL DEFAULT 1,
  pulse_beacon_lvl INTEGER NOT NULL DEFAULT 1,
  adopted_producer_id TEXT,
  adopted_at INTEGER,
  adopted_period_id TEXT,
  shield_ends_at INTEGER NOT NULL DEFAULT 0,
  newbie_shield_ends_at INTEGER NOT NULL DEFAULT 0,
  raids_used INTEGER NOT NULL DEFAULT 0,
  scouts_used INTEGER NOT NULL DEFAULT 0,
  period_id TEXT NOT NULL,
  streak INTEGER NOT NULL DEFAULT 0,
  streak_skips_used_week INTEGER NOT NULL DEFAULT 0,
  streak_week_id INTEGER NOT NULL DEFAULT 0,
  streak_shield_tokens INTEGER NOT NULL DEFAULT 0,
  last_seen_period_id TEXT,
  equipped_skin TEXT NOT NULL DEFAULT 'default',
  first_defense_win INTEGER NOT NULL DEFAULT 0,
  first_raid_win INTEGER NOT NULL DEFAULT 0,
  last_raid_req_at INTEGER NOT NULL DEFAULT 0,
  last_upgrade_at INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  is_bot INTEGER NOT NULL DEFAULT 0,
  eligible_for_prizes INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE sectors (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('nursery', 'open')),
  created_at INTEGER NOT NULL
);

CREATE TABLE scouts (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  sector_id INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  moves_used INTEGER NOT NULL DEFAULT 0,
  period_id TEXT NOT NULL
);

CREATE TABLE scouts_intel (
  player_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  walls_lvl INTEGER NOT NULL,
  turrets_lvl INTEGER NOT NULL,
  node_core_lvl INTEGER NOT NULL,
  shielded INTEGER NOT NULL,
  core_band TEXT NOT NULL DEFAULT 'fair',
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, target_id)
);

CREATE TABLE raids (
  id TEXT PRIMARY KEY,
  attacker_id TEXT NOT NULL,
  defender_id TEXT NOT NULL,
  stance TEXT NOT NULL CHECK (stance IN ('strike', 'siege', 'swarm')),
  revenge INTEGER NOT NULL DEFAULT 0,
  revenge_for_raid_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  period_id TEXT NOT NULL,
  attack INTEGER NOT NULL,
  defense INTEGER NOT NULL,
  winner TEXT NOT NULL CHECK (winner IN ('attacker', 'defender')),
  loot_core INTEGER NOT NULL DEFAULT 0,
  loot_pulse INTEGER NOT NULL DEFAULT 0,
  defense_reward_core INTEGER NOT NULL DEFAULT 0,
  defender_shield_ends_at INTEGER NOT NULL DEFAULT 0,
  revenge_used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  raid_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('attacker', 'defender')),
  unread INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE producers_cache (
  producer_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  vhp INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('core', 'cosmetic', 'pass')),
  package_id TEXT NOT NULL,
  core_amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'disabled' CHECK (status IN ('disabled', 'pending', 'paid', 'cancelled')),
  created_at INTEGER NOT NULL
);

CREATE TABLE cosmetics (
  player_id TEXT NOT NULL,
  skin_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, skin_id)
);

CREATE TABLE config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE periods (
  id TEXT PRIMARY KEY,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL
);

CREATE INDEX idx_players_sector_xy ON players(sector_id, x, y);
CREATE INDEX idx_players_pulse ON players(pulse DESC);
CREATE INDEX idx_players_season_pulse ON players(season_pulse DESC);
CREATE INDEX idx_players_producer ON players(adopted_producer_id);
CREATE INDEX idx_reports_player_unread ON reports(player_id, unread);
CREATE INDEX idx_raids_idempotency ON raids(idempotency_key);
CREATE INDEX idx_producers_vhp ON producers_cache(vhp DESC);

INSERT INTO sectors (id, kind, created_at) VALUES (1, 'nursery', 0);

-- Optimistic-lock helper: inserting NULL here fails and rolls back a batch.
CREATE TABLE _guard (v INTEGER NOT NULL);
