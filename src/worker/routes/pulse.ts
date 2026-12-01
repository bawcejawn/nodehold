import { Hono } from 'hono';
import { DEFAULT_SKIN, SKINS, beaconPulsePerHour, periodId, producerBoostBp, pulseEarned } from '../../game';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import type { AppEnv } from '../env';
import { readFlags, seasonId, sponsorNames } from '../flags';
import { guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';
import { PRODUCER_CACHE_MS } from '../producers';

export const pulse = new Hono<AppEnv>();

interface ProducerRow {
  producer_id: string;
  display_name: string;
  vhp: number;
  updated_at: number;
  featured: number;
}

/** GET /api/producers: cached public VHP, the boost each one gives, and how fresh it is. Never writes. */
pulse.get('/producers', async (c) => {
  const res = await c.env.DB.prepare('SELECT * FROM producers_cache ORDER BY vhp DESC LIMIT 100').all<ProducerRow>();
  const rows = res.results;
  const maxVhp = rows.reduce((m, r) => Math.max(m, r.vhp), 1);
  const asOf = rows.reduce((m, r) => Math.max(m, r.updated_at), 0);
  const sponsors = sponsorNames(c.env);
  return c.json({
    asOf: asOf || null,
    stale: asOf > 0 && c.var.now - asOf > PRODUCER_CACHE_MS * 2,
    producers: rows.map((r) => ({
      id: r.producer_id,
      name: r.display_name,
      vhp: r.vhp,
      boostBp: producerBoostBp(r.vhp, maxVhp),
      featured: r.featured === 1 || sponsors.includes(r.display_name),
    })),
  });
});

/** POST /api/producers/:id/adopt: pick a producer. Changing is free, once per daily reset. */
pulse.post('/producers/:id/adopt', async (c) => {
  const id = c.req.param('id');
  const body = await readJson(c);
  const exists = await c.env.DB.prepare('SELECT producer_id FROM producers_cache WHERE producer_id = ?').bind(id).first();
  if (!exists) throw new ApiError(404, 'no_producer', 'That producer is not in the list.');
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  if (live.adopted_producer_id === id) return c.json({ ok: true, unchanged: true, revision: row.revision });
  const today = periodId(c.var.now);
  if (live.adopted_producer_id && live.adopted_period_id === today) {
    throw new ApiError(400, 'once_per_reset', 'You can change producers once per daily reset. Try again after midnight UTC.');
  }
  const after = { ...live, adopted_producer_id: id, adopted_at: c.var.now, adopted_period_id: today };
  await runGuardedBatch(c.env.DB, [updatePlayerStatement(c.env.DB, row, after), guardStatement(c.env.DB)]);
  return c.json({ ok: true, revision: row.revision + 1 });
});

interface BoardRow {
  id: string;
  display_name: string;
  pulse: number;
  season_pulse: number;
  pulse_updated_at: number;
  pulse_beacon_lvl: number;
}

/** GET /api/leaders?board=pulse|season|producer. House bases are hidden. No payouts. */
pulse.get('/leaders', async (c) => {
  const board = c.req.query('board') ?? 'pulse';
  const db = c.env.DB;
  const now = c.var.now;
  const live = (r: BoardRow) => pulseEarned(r.pulse_beacon_lvl, Math.max(0, now - r.pulse_updated_at));
  if (board === 'producer') {
    const res = await db
      .prepare(
        `SELECT p.adopted_producer_id AS id, COALESCE(pc.display_name, p.adopted_producer_id) AS name,
           SUM(p.pulse) AS pulse, COUNT(*) AS adopters
         FROM players p LEFT JOIN producers_cache pc ON pc.producer_id = p.adopted_producer_id
         WHERE p.adopted_producer_id IS NOT NULL AND p.is_bot = 0
         GROUP BY p.adopted_producer_id ORDER BY pulse DESC LIMIT 50`,
      )
      .all<{ id: string; name: string; pulse: number; adopters: number }>();
    return c.json({ board, rows: res.results.map((r, i) => ({ rank: i + 1, ...r })) });
  }
  if (board === 'season') {
    const season = seasonId(c.env);
    const res = await db
      .prepare(
        'SELECT id, display_name, pulse, season_pulse, pulse_updated_at, pulse_beacon_lvl FROM players WHERE is_bot = 0 AND season_id = ? ORDER BY season_pulse DESC LIMIT 60',
      )
      .bind(season)
      .all<BoardRow>();
    const rows = res.results
      .map((r) => ({ id: r.id, name: r.display_name, pulse: r.season_pulse + live(r) }))
      .sort((a, b) => b.pulse - a.pulse)
      .slice(0, 50)
      .map((r, i) => ({ rank: i + 1, ...r, you: r.id === c.var.playerId }));
    return c.json({ board, season, rows });
  }
  if (board !== 'pulse') throw new ApiError(400, 'bad_board', 'Unknown board.');
  const res = await db
    .prepare(
      'SELECT id, display_name, pulse, season_pulse, pulse_updated_at, pulse_beacon_lvl FROM players WHERE is_bot = 0 ORDER BY pulse DESC LIMIT 60',
    )
    .all<BoardRow>();
  const rows = res.results
    .map((r) => ({ id: r.id, name: r.display_name, pulse: r.pulse + live(r) }))
    .sort((a, b) => b.pulse - a.pulse)
    .slice(0, 50)
    .map((r, i) => ({ rank: i + 1, ...r, you: r.id === c.var.playerId }));
  return c.json({ board, rows });
});

/** GET /api/shop: free skins and flag-aware purchase stubs. */
pulse.get('/shop', async (c) => {
  const { live } = await loadLive(c);
  const owned = await c.env.DB.prepare('SELECT skin_id FROM cosmetics WHERE player_id = ?').bind(live.id).all<{ skin_id: string }>();
  const have = new Set([DEFAULT_SKIN, ...owned.results.map((r) => r.skin_id)]);
  const flags = readFlags(c.env);
  return c.json({
    skins: SKINS.map((s) => ({ ...s, unlocked: have.has(s.id), equipped: live.equipped_skin === s.id })),
    flags,
    purchasesOpen: false,
    notes: {
      core: 'Buying Core with VHP is not open yet.',
      weeklyPrize:
        'A free weekly prize, funded by Knode or a sponsor, may come later. There is no entry fee, and player VHP is never taken to fund it.',
    },
    pulsePerHour: beaconPulsePerHour(live.pulse_beacon_lvl),
  });
});

pulse.post('/shop/equip', async (c) => {
  const body = await readJson(c);
  const skinId = typeof body.skinId === 'string' ? body.skinId : '';
  if (!SKINS.some((s) => s.id === skinId)) throw new ApiError(404, 'no_skin', 'Unknown skin.');
  const { row, live } = await loadLive(c, true);
  if (skinId !== DEFAULT_SKIN) {
    const owned = await c.env.DB.prepare('SELECT 1 FROM cosmetics WHERE player_id = ? AND skin_id = ?').bind(live.id, skinId).first();
    if (!owned) throw new ApiError(403, 'locked', 'You have not unlocked that skin yet.');
  }
  await runGuardedBatch(c.env.DB, [updatePlayerStatement(c.env.DB, row, { ...live, equipped_skin: skinId }), guardStatement(c.env.DB)]);
  return c.json({ ok: true, revision: row.revision + 1 });
});

/**
 * POST /api/shop/buy: purchases are not built in v1. 403 while the flags are off.
 * Even with a flag on, nothing is sold until the verified on-chain step exists (Carl's later step).
 */
pulse.post('/shop/buy', (c) => {
  const flags = readFlags(c.env);
  if (!flags.VHP_PURCHASES_ENABLED && !flags.COSMETICS_PURCHASES_ENABLED && !flags.SEASON_PASS_ENABLED) {
    throw new ApiError(403, 'purchases_disabled', 'Buying Core with VHP is not open yet.');
  }
  throw new ApiError(501, 'not_built', 'Purchases are not available in this version.');
});
