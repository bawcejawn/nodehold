-- Planned attacks: stars, how much was destroyed, and the battle (setup and drops) so both sides can watch it.
ALTER TABLE raids ADD COLUMN stars INTEGER;
ALTER TABLE raids ADD COLUMN destruction INTEGER;
ALTER TABLE raids ADD COLUMN battle TEXT;
