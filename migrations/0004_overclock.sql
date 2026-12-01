-- Nodehold v2: Overclock timer (collect one hour of Generator output every 3 hours).
-- IF NOT EXISTS so the in-browser practice build can apply it to an old save.

CREATE TABLE IF NOT EXISTS timers (
  player_id TEXT PRIMARY KEY,
  overclock_at INTEGER NOT NULL DEFAULT 0
);
