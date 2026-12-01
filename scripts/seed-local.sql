-- Demo producers for LOCAL play only (fictional names and made-up VHP numbers).
-- Run: npx wrangler d1 execute nodehold --local --file scripts/seed-local.sql
-- The live game gets real public producer stats from KOINOS_RPC_URL instead.
INSERT OR REPLACE INTO producers_cache (producer_id, display_name, vhp, updated_at, featured) VALUES
  ('demo-harbor', 'Demo Harbor Node', 4200000, CAST(strftime('%s','now') AS INTEGER) * 1000, 1),
  ('demo-lantern', 'Demo Lantern Node', 1800000, CAST(strftime('%s','now') AS INTEGER) * 1000, 0),
  ('demo-pebble', 'Demo Pebble Node', 250000, CAST(strftime('%s','now') AS INTEGER) * 1000, 0);
