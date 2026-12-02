-- v2 overhaul step 12: Node Index. Prime forms you found and pages you completed.
CREATE TABLE IF NOT EXISTS unit_primes (
  player_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, kind)
);

CREATE TABLE IF NOT EXISTS index_claims (
  player_id TEXT NOT NULL,
  page TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, page)
);
