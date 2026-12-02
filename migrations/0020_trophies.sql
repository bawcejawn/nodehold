-- Trophies for the league ladder. Highest ever, for the Climber achievement.
ALTER TABLE players ADD COLUMN trophies INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN best_trophies INTEGER NOT NULL DEFAULT 0;
ALTER TABLE raids ADD COLUMN trophies INTEGER;
