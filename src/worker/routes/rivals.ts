// Rivals: the nodes around you ranked by Strength and by this week's Signal Rating.
import { Hono } from 'hono';
import {
  RAID_SHIELD_MS,
  REVENGE_WINDOW_MS,
  dueRivalRaids,
  fitIntoVault,
  protectWithMods,
  crewAttack,
  defenseReward,
  simulate,
  trophyChange,
  rivalSlot,
  vaultCapacity,
  vaultProtectPct,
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
  crewRaidKept,
  seasonEndMs,
  seasonIndex,
  seasonNumber,
  seasonStartMs,
  wantedBounty,
  forkBadge,
  leagueOf,
} from '../../game';
import { loadLive } from '../common';
import { crewSetup } from '../crews';
import { randomId } from '../crypto';
import type { AppEnv } from '../env';
import { type PlayerRow, StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';
import { loadLayout, loadLayoutPct, loadPower } from '../power';
import { placedFor } from './bases';
import { loadStars } from './campaign';
import { findWanted } from '../wanted';
import { ratingsBetween, seasonRanks, seasonTitle, settleLastSeason } from '../seasons';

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
  const [raids, strengths, claims, zaps] = await Promise.all([
    db
      .prepare(
        `SELECT id, attacker_id, defender_id, attack, defense, winner, revenge, revenge_used, loot_core, created_at FROM raids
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
        loot_core: number;
        created_at: number;
      }>(),
    Promise.all(all.map((a) => strengthOf(db, a.base))),
    db.prepare(`SELECT player_id, page FROM index_claims WHERE player_id IN (${marks})`).bind(...ids).all<{ player_id: string; page: string }>(),
    db
      .prepare(`SELECT player_id, kind, COUNT(*) AS n FROM world_claims WHERE kind IN ('zap', 'bounty') AND at >= ? AND player_id IN (${marks}) GROUP BY player_id, kind`)
      .bind(weekStart, ...ids)
      .all<{ player_id: string; kind: string; n: number }>(),
  ]);
  const zapsOf = new Map(zaps.results.filter((z) => z.kind === 'zap').map((z) => [z.player_id, z.n]));
  const bountiesOf = new Map(zaps.results.filter((z) => z.kind === 'bounty').map((z) => [z.player_id, z.n]));
  const wanted = await findWanted(db, placed.map((p) => p.base.id), weekStart);
  const records: RaidRecord[] = raids.results.map((r) => ({
    attackerId: r.attacker_id,
    defenderId: r.defender_id,
    attack: r.attack,
    defense: r.defense,
    winner: r.winner,
    revenge: r.revenge === 1,
  }));
  const season = seasonIndex(now);
  const [seasonRatings, lastSeason] = await Promise.all([
    ratingsBetween(db, ids, seasonStartMs(season), now + 1),
    db
      .prepare('SELECT season, rank, rating FROM season_results WHERE player_id = ? ORDER BY season DESC LIMIT 1')
      .bind(live.id)
      .first<{ season: number; rank: number; rating: number }>(),
  ]);
  const seasonRankOf = seasonRanks(
    all.map((a) => ({ id: a.base.id, house: a.base.is_bot === 1 })),
    seasonRatings,
  );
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
      forkBadge: forkBadge(b.forks ?? 0),
      trophies: b.trophies ?? 0,
      league: leagueOf(b.trophies ?? 0).name,
      badge: bestIndexTitle(claims.results.filter((r) => r.player_id === b.id).map((r) => r.page)),
      strength: s.power,
      attack: s.attack,
      defense: s.defense,
      rating: signalRating(records, b.id, zapsOf.get(b.id) ?? 0, bountiesOf.get(b.id) ?? 0),
      wanted: wanted?.id === b.id,
      seasonRating: seasonRatings.get(b.id) ?? 0,
      seasonRank: seasonRankOf.get(b.id) ?? null,
      winsThisWeek: raids.results.filter((r) => r.attacker_id === b.id && r.winner === 'attacker').length,
      zapsThisWeek: zapsOf.get(b.id) ?? 0,
      raidedYouThisWeek: raidedYou.length,
      coreTakenThisWeek: raidedYou.filter((r) => r.winner === 'attacker').reduce((sum, r) => sum + r.loot_core, 0),
      revengeRaidId: revenge?.id ?? null,
      // Roughly beatable: your best attack is above their defense.
      beatable: !isYou && myStrength.attack > s.defense,
      shielded: isShielded({ newbieShieldEndsAt: b.newbie_shield_ends_at, shieldEndsAt: b.shield_ends_at }, now),
      growing: !isYou && isBullying(live.node_core_lvl, b.node_core_lvl),
      locked: plot >= 0 && plotZone(plot) > open,
      at: plot >= 0 ? w.plots[plot] ?? null : null,
    };
  });
  // Rival crews (computer-run) are on the weekly board too, so there is always someone to pass.
  const players = [...nodes].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.strength - a.strength);
  // Weekly titles go to players only: crews are on the board to chase, but never take a title.
  let titleRank = 0;
  const ladder = players.map((nd, i) => {
    const title = !nd.house && (nd.rating ?? 0) > 0 ? weekTitle(++titleRank) : null;
    return { ...nd, weekRank: i + 1, title };
  });
  const byStrength = [...nodes].sort((a, b) => b.strength - a.strength);
  // Your Nemesis: whoever took the most Core from you this week.
  const nemesis = nodes
    .filter((nd) => !nd.isYou && nd.coreTakenThisWeek > 0)
    .sort((a, b) => b.coreTakenThisWeek - a.coreTakenThisWeek || b.raidedYouThisWeek - a.raidedYouThisWeek)[0];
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
    nemesis: nemesis ?? null,
    wanted: nodes.find((nd) => nd.wanted) ?? null,
    season: {
      number: seasonNumber(season),
      endsAt: seasonEndMs(season),
      ladder: [...nodes].sort((a, b) => b.seasonRating - a.seasonRating || b.strength - a.strength),
      lastResult: lastSeason
        ? { number: seasonNumber(lastSeason.season), rank: lastSeason.rank, rating: lastSeason.rating, title: seasonTitle(lastSeason.rank) }
        : null,
    },
    wantedBounty: wantedBounty(live.node_core_lvl),
  });
});

/**
 * POST /api/rivals/sync: rival crews that were due to raid you since your last visit do so now,
 * each at its own planned time. Only Core is taken (never Pulse), and shields are respected.
 */
rivals.post('/rivals/sync', async (c) => {
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  // Seasons: write your finish for the season that just ended (once) and unlock its base looks.
  const neighbours = await placedFor(db, live);
  const settle = await settleLastSeason(
    db,
    live.id,
    [{ id: live.id, house: false }, ...neighbours.map((p) => ({ id: p.base.id, house: p.base.is_bot === 1 }))],
    now,
  );
  if (settle.length) await db.batch(settle);
  const saved = await db.prepare('SELECT slot FROM rival_sync WHERE player_id = ?').bind(live.id).first<{ slot: number }>();
  if (!saved) {
    await db.prepare('INSERT OR IGNORE INTO rival_sync (player_id, slot) VALUES (?, ?)').bind(live.id, rivalSlot(now)).run();
    return c.json({ ok: true, raids: 0 });
  }
  const { raids: plans, synced } = dueRivalRaids(live.id, saved.slot, now);
  if (synced === saved.slot) return c.json({ ok: true, raids: 0 });
  const mark = db.prepare('UPDATE rival_sync SET slot = ? WHERE player_id = ? AND slot = ?').bind(synced, live.id, saved.slot);
  const near = plans.length ? neighbours : [];
  const crews = near.filter((p) => p.base.is_bot === 1).map((p) => p.base);
  // Crews step back as real players move in: fewer crew raids, none at 10 real neighbours.
  const realNeighbours = near.filter((p) => p.base.is_bot !== 1).length;
  if (crews.length === 0) {
    await mark.run();
    return c.json({ ok: true, raids: 0 });
  }
  const [power, layout] = await Promise.all([loadPower(db, live.id), loadLayout(db, live.id, live.walls_lvl, live.turrets_lvl, live.node_core_lvl)]);
  const p: PlayerRow = { ...live };
  const statements: D1PreparedStatement[] = [];
  let count = 0;
  for (const plan of plans) {
    if (plan.at < live.created_at) continue;
    if (!crewRaidKept(plan.slot, realNeighbours)) continue;
    if (isShielded({ newbieShieldEndsAt: p.newbie_shield_ends_at, shieldEndsAt: p.shield_ends_at }, plan.at)) continue;
    const crew = crews[plan.pick % crews.length]!;
    // The crew keeps pace with you: it fights at your Node Core level (walls and turrets one behind).
    const grow = Math.min(8, Math.max(1, p.node_core_lvl));
    // A real battle on your own layout. The crew scouts two sides and comes in where you are weaker.
    const setup = crewSetup(p, layout, power.defensePct, plan.bonusPct);
    const attack = crewAttack(setup, plan.pick);
    const result = simulate(setup, attack.drops);
    const dProtect = protectWithMods(vaultProtectPct(p.vault_lvl), power.protectPct);
    const unprotected = Math.floor((p.core * (100 - dProtect)) / 100);
    const won = result.stars > 0;
    const outcome = {
      winner: (won ? 'attacker' : 'defender') as 'attacker' | 'defender',
      attack: 0,
      defense: 0,
      lootCore: won ? Math.max(0, Math.floor((Math.min(200 * grow, Math.floor((unprotected * 20) / 100)) * result.destruction) / 100)) : 0,
      defenseRewardCore: won ? 0 : defenseReward(p.walls_lvl, p.turrets_lvl),
    };
    // Trophies: holding wins some, losing costs half what a real attack would (a crew is not a real player).
    const tc = trophyChange(result.stars, p.trophies ?? 0, p.trophies ?? 0);
    const dTrophies = won ? -Math.min(p.trophies ?? 0, Math.ceil(-tc.defender / 2)) : tc.defender;
    p.trophies = Math.max(0, (p.trophies ?? 0) + dTrophies);
    p.best_trophies = Math.max(p.best_trophies ?? 0, p.trophies);
    statements.push(
      db
        .prepare(
          `UPDATE players SET node_core_lvl = MAX(node_core_lvl, ?), raid_camp_lvl = MAX(raid_camp_lvl, ?),
             walls_lvl = MAX(walls_lvl, ?), turrets_lvl = MAX(turrets_lvl, ?) WHERE id = ? AND is_bot = 1`,
        )
        .bind(grow, grow, Math.max(1, grow - 1), Math.max(1, grow - 1), crew.id),
    );
    const raidId = randomId(12);
    const before = p.core;
    let shield: number | null = null;
    if (outcome.winner === 'attacker') {
      p.core -= outcome.lootCore;
      p.shield_ends_at = plan.at + RAID_SHIELD_MS;
      shield = p.shield_ends_at;
      statements.push(db.prepare('UPDATE players SET core = core + ? WHERE id = ?').bind(outcome.lootCore, crew.id));
    } else {
      p.core = fitIntoVault(p.core, outcome.defenseRewardCore, vaultCapacity(p.vault_lvl));
      p.first_defense_win = 1;
    }
    const reward = Math.max(0, p.core - before);
    statements.push(
      db
        .prepare(
          `INSERT INTO raids (id, attacker_id, defender_id, stance, revenge, revenge_for_raid_id, idempotency_key, period_id,
             attack, defense, winner, loot_core, loot_pulse, defense_reward_core, defender_shield_ends_at, created_at, stars, destruction, battle)
           VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          raidId,
          crew.id,
          p.id,
          plan.stance,
          `rival:${p.id}:${plan.slot}`,
          p.period_id,
          outcome.attack,
          outcome.defense,
          outcome.winner,
          outcome.lootCore,
          reward,
          shield ?? 0,
          plan.at,
          result.stars,
          result.destruction,
          JSON.stringify({ setup, drops: attack.drops }),
        ),
      db.prepare('INSERT INTO reports (id, player_id, raid_id, role, unread, body, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)').bind(
        randomId(12),
        p.id,
        raidId,
        'defender',
        JSON.stringify({
          role: 'defender',
          raidId,
          opponentId: crew.id,
          opponentName: crew.display_name,
          stance: plan.stance,
          revenge: false,
          winner: outcome.winner,
          attack: outcome.attack,
          defense: outcome.defense,
          lootCore: outcome.lootCore,
          lootPulse: 0,
          defenseRewardCore: reward,
          defenderShieldEndsAt: shield,
          revengeUntil: outcome.winner === 'attacker' ? plan.at + REVENGE_WINDOW_MS : null,
          stars: result.stars,
          destruction: result.destruction,
          trophies: dTrophies,
          from: attack.side,
        }),
        plan.at,
      ),
    );
    count++;
  }
  try {
    await runGuardedBatch(db, [mark, guardStatement(db), ...(count ? [updatePlayerStatement(db, row, p), guardStatement(db)] : []), ...statements]);
  } catch (err) {
    // Another tab synced first: nothing to do.
    if (err instanceof StaleRevisionError || String(err).includes('UNIQUE')) return c.json({ ok: true, raids: 0 });
    throw err;
  }
  return c.json({ ok: true, raids: count });
});
