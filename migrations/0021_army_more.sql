-- Arcers (Node Core 3) and Menders (Node Core 6): two more troops to train.
ALTER TABLE army ADD COLUMN arcer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE army ADD COLUMN mender INTEGER NOT NULL DEFAULT 0;
