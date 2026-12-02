-- Hard Fork (prestige): how many times a player has restarted their node for a permanent bonus.
ALTER TABLE players ADD COLUMN forks INTEGER NOT NULL DEFAULT 0;
