// Rivals: the nodes around you ranked by Strength and by this week's Signal Rating.
import { Hono } from 'hono';
import {
  REVENGE_WINDOW_MS,
  bestIndexTitle,
  type RaidRecord,
  buildWorld,
  isBullying,
  isShielded,
  nodeStrength,
  openGateCount,
  plotZone,
  signalRating,
  weekStartMs,
  weekTitle,
} from '../../game';
import { loadLive } from '../common';
import type { AppEnv } from '../env';
import type { PlayerRow } from '../player';
import { loadLayoutPct, loadPower } from '../power';
import { placedFor } from './bases';
import { loadStars } from './campaign';

export const rivals = new Hono<AppEnv>();

const WEEK_MS = 7 * 86_400_000;

async function strengthOf(db: D1Database, p: PlayerRow) {
  const [power, layoutPct] = await Promise.all([
    loadPower(db, p.id),
    loadLayoutPct(db, { id: p.id, walls: p.walls_lvl, turrets: p.turrets_lvl, isBot: p.is_bot === 1 }),
  ]);
  return nodeStrength({
    raidCampLevel: p.raid_camp_lvl,
    wallsLevel: p.walls_lvl,
    turretsLevel: p.turrets_lvl,
    attackPct: power.attackPct,
    defensePct: power.defensePct,
    layoutPct,
  });
}

/** GET /api/rivals: you and the nodes in your Wastes, with Strength and this week's Signal Rating. Never writes. */
rivals.get('/rivals', async (c) => {
  const { live } = await loadLive(c);
  const db = c.env.DB;
  const now = c.var.now;
  const weekStart = weekStartMs(now);
  const [placed, stars] = await Promise.all([placedFor(db, live), loadStars(db, live.id)]);
  const open = openGateCount(stars);
  const all = [{ base: live as PlayerRow, plot: -1 }, ...placed];
  const ids = all.map((a) => a.base.id);
  const marks = ids.map(() => '?').join(', ');
  const [raids, strengths, claims] = await Promise.all([
    db
      .prepare(
        `SELECT id, attacker_id, defender_id, attack, defense, winner, revenge, revenge_used, created_at FROM raids
         WHERE created_at >= ? AND (attacker_id IN (${marks}) OR defender_id IN (${marks}))`,
      )
      .bind(weekStart, ...ids, ...ids)
      .all<{
        id: string;
        attacker_id: string;
        defender_id: string;
        attack: number;
        defense: number;
        winner: 'attacker' | 'defender';
        revenge: number;
        revenge_used: number;
        created_at: number;
      }>(),
    Promise.all(all.map((a) => strengthOf(db, a.base))),
    db.prepare(`SELECT player_id, page FROM index_claims WHERE player_id IN (${marks})`).bind(...ids).all<{ player_id: string; page: string }>(),
  ]);
  const records: RaidRecord[] = raids.results.map((r) => ({
    attackerId: r.attacker_id,
    defenderId: r.defender_id,
    attack: r.attack,
    defense: r.defense,
    winner: r.winner,
    revenge: r.revenge === 1,
  }));
  const myStrength = strengths[0]!;
  const w = buildWorld();
  const nodes = all.map(({ base: b, plot }, i) => {
    const isYou = b.id === live.id;
    const raidedYou = raids.results.filter((r) => r.attacker_id === b.id && r.defender_id === live.id);
    const revenge = raidedYou.find((r) => r.winner === 'attacker' && r.revenge_used === 0 && r.created_at > now - REVENGE_WINDOW_MS);
    const s = strengths[i]!;
    return {
      id: b.id,
      name: b.display_name,
      isYou,
      house: b.is_bot === 1,
      badge: bestIndexTitle(claims.results.filter((r) => r.player_id === b.id).map((r) => r.page)),
      strength: s.power,
      attack: s.attack,
      defense: s.defense,
      rating: b.is_bot === 1 ? null : signalRating(records, b.id),
      raidedYouThisWeek: raidedYou.length,
      revengeRaidId: revenge?.id ?? null,
      // Roughly beatable: your best attack is above their defense.
      beatable: !isYou && myStrength.attack > s.defense,
      shielded: isShielded({ newbieShieldEndsAt: b.newbie_shield_ends_at, shieldEndsAt: b.shield_ends_at }, now),
      growing: !isYou && isBullying(live.node_core_lvl, b.node_core_lvl),
      locked: plot >= 0 && plotZone(plot) > open,
      at: plot >= 0 ? w.plots[plot] ?? null : null,
    };
  });
  const players = nodes.filter((nd) => !nd.house).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.strength - a.strength);
  const ladder = players.map((nd, i) => ({ ...nd, weekRank: i + 1, title: (nd.rating ?? 0) > 0 ? weekTitle(i + 1) : null }));
  const byStrength = [...nodes].sort((a, b) => b.strength - a.strength);
  return c.json({
    weekEndsAt: weekStart + WEEK_MS,
    you: {
      strengthRank: byStrength.findIndex((nd) => nd.isYou) + 1,
      weekRank: ladder.findIndex((nd) => nd.isYou) + 1,
      rating: ladder.find((nd) => nd.isYou)?.rating ?? 0,
      strength: myStrength.power,
    },
    byStrength,
    ladder,
  });
});
