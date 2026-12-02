-- Free 4-week seasons: each player's finish in a season, written once when they first visit after it ends.
-- rank 0 = no top-3 finish. Titles and base looks only, never prizes.
CREATE TABLE IF NOT EXISTS season_results (
  player_id TEXT NOT NULL,
  season INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  rating INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, season)
);
