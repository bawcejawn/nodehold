// Other nodes in the Wastes: the bases and outposts you walk up to and raid.
// Your sector's closest nodes stand on plots beside the road. Walking up to one shows its defense.
import { Hono } from 'hono';
import {
  INTEL_MS,
  REVENGE_WINDOW_MS,
  attackPower,
  boosted,
  buildWorld,
  coreBand,
  defenseMix,
  defensePower,
  isBullying,
  isShielded,
  openGateCount,
  placeBases,
  plotZone,
  stancePct,
  strengthHint,
  vaultCapacity,
  weekStartMs,
} from '../../game';
import { ApiError, loadLive } from '../common';
import { bumpStatement } from '../daily';
import type { AppEnv } from '../env';
import { findWanted } from '../wanted';
import { seasonId } from '../flags';
import { type PlayerRow, materialize } from '../player';
import { loadDefenseFor, loadPower } from '../power';
import { loadStars } from './campaign';

export const bases = new Hono<AppEnv>();

/** The nodes placed in this player's Wastes, closest first. */
export async function placedFor(db: D1Database, me: PlayerRow): Promise<{ base: PlayerRow; plot: number }[]> {
  const rows = await db.prepare('SELECT * FROM players WHERE sector_id = ? AND id != ?').bind(me.sector_id, me.id).all<PlayerRow>();
  return placeBases(me, rows.results);
}

/** GET /api/world/bases: every node standing in your Wastes, with its defense. Never writes. */
bases.get('/world/bases', async (c) => {
  const { live } = await loadLive(c);
  const db = c.env.DB;
  const now = c.var.now;
  const [placed, stars, revenge, visited, myPower] = await Promise.all([
    placedFor(db, live),
    loadStars(db, live.id),
    db
      .prepare("SELECT id, attacker_id FROM raids WHERE defender_id = ? AND winner = 'attacker' AND revenge_used = 0 AND created_at > ?")
      .bind(live.id, now - REVENGE_WINDOW_MS)
      .all<{ id: string; attacker_id: string }>(),
    db.prepare('SELECT target_id FROM scouts_intel WHERE player_id = ? AND expires_at > ?').bind(live.id, now).all<{ target_id: string }>(),
    loadPower(db, live.id),
  ]);
  const open = openGateCount(stars);
  const revengeBy = new Map(revenge.results.map((r) => [r.attacker_id, r.id]));
  const seen = new Set(visited.results.map((v) => v.target_id));
  const defBy = await loadDefenseFor(
    db,
    placed.map(({ base }) => ({ id: base.id, walls: base.walls_lvl, turrets: base.turrets_lvl, isBot: base.is_bot === 1 })),
  );
  const wanted = await findWanted(db, placed.map((p) => p.base.id), weekStartMs(now));
  const w = buildWorld();
  const season = seasonId(c.env);
  return c.json({
    openGates: open,
    bases: placed.map(({ base: row, plot }) => {
      const b = materialize(row, { now, boost: { producerVhp: null, maxVhp: 1 }, seasonId: season });
      const at = w.plots[plot]!;
      const def = defBy.get(b.id) ?? { pct: 0, layout: { strike: 0, siege: 0, swarm: 0 } };
      const mix = defenseMix(b.walls_lvl, b.turrets_lvl);
      const shieldEnds = Math.max(b.shield_ends_at, b.newbie_shield_ends_at);
      const locked = plotZone(plot) > open;
      return {
        id: b.id,
        name: b.display_name,
        x: at.x,
        y: at.y,
        plot,
        isYou: false,
        house: b.is_bot === 1,
        skin: b.equipped_skin,
        shielded: isShielded({ newbieShieldEndsAt: b.newbie_shield_ends_at, shieldEndsAt: b.shield_ends_at }, now),
        shieldEndsAt: shieldEnds > now ? shieldEnds : null,
        inRange: !locked,
        locked,
        growing: isBullying(live.node_core_lvl, b.node_core_lvl),
        visited: seen.has(b.id),
        revengeRaidId: revengeBy.get(b.id) ?? null,
        wanted: wanted?.id === b.id,
        intel: {
          walls: b.walls_lvl,
          turrets: b.turrets_lvl,
          nodeCore: b.node_core_lvl,
          mix,
          defenseBonusPct: def.pct,
          layoutPct: def.layout,
          stockpile: coreBand(b.core, vaultCapacity(b.vault_lvl)),
          shielded: false,
          expiresAt: now + INTEL_MS,
          hint: (['strike', 'siege', 'swarm'] as const).map((s) => ({
            stance: s,
            strength: strengthHint(
              boosted(attackPower(live.raid_camp_lvl, stancePct(s, mix, false)), myPower.attackPct[s]),
              boosted(defensePower(b.walls_lvl, b.turrets_lvl), def.pct + def.layout[s]),
            ),
          })),
        },
      };
    }),
  });
});

/** POST /api/world/bases/:id/visit: you walked up to a node. Counts for the "visit bases" missions once a day per node. */
bases.post('/world/bases/:id/visit', async (c) => {
  const { live } = await loadLive(c);
  const db = c.env.DB;
  const now = c.var.now;
  const id = c.req.param('id');
  const placed = (await placedFor(db, live)).find((p) => p.base.id === id);
  if (!placed) throw new ApiError(404, 'no_target', 'That base is not in your Wastes.');
  if (plotZone(placed.plot) > openGateCount(await loadStars(db, live.id))) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  const known = await db
    .prepare('SELECT 1 AS k FROM scouts_intel WHERE player_id = ? AND target_id = ? AND expires_at > ?')
    .bind(live.id, id, now)
    .first<{ k: number }>();
  const b = placed.base;
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO scouts_intel (player_id, target_id, walls_lvl, turrets_lvl, node_core_lvl, shielded, core_band, expires_at)
         VALUES (?, ?, ?, ?, ?, 0, 'fair', ?)
         ON CONFLICT(player_id, target_id) DO UPDATE SET walls_lvl = excluded.walls_lvl, turrets_lvl = excluded.turrets_lvl,
           node_core_lvl = excluded.node_core_lvl, expires_at = excluded.expires_at`,
      )
      .bind(live.id, id, b.walls_lvl, b.turrets_lvl, b.node_core_lvl, now + INTEL_MS),
  ];
  if (!known) {
    const bump = bumpStatement(db, live.id, live.period_id, { scouted: 1 });
    if (bump) statements.push(bump);
  }
  await db.batch(statements);
  return c.json({ ok: true, first: !known });
});
