import { Hono } from 'hono';
import {
  INTEL_MS,
  RAID_RATE_LIMIT_MS,
  RAID_SHIELD_MS,
  REVENGE_WINDOW_MS,
  attackPower,
  coreBand,
  defenseMix,
  defensePower,
  fitIntoVault,
  isBullying,
  isCounterStance,
  isRookie,
  outpostLootFloor,
  OUTPOST_SHIELD_MS,
  CACHE_REWARD_PULSE,
  cacheRewardCore,
  isDirection,
  isShielded,
  isStance,
  manhattan,
  resolveRaid,
  scoutRange,
  shieldAfterAttacking,
  stancePct,
  step,
  strengthHint,
  vaultCapacity,
  vaultProtectPct,
  boosted,
  protectWithMods,
  openGateCount,
  plotZone,
  periodDay,
  wantedBounty,
  weekStartMs,
  type BattleSetup,
  type Boost,
  checkBoosts,
  BATTLE_MAX_S,
  trophyChange,
  leagueBonus,
  type ArmyState,
  spendTroops,
  defenseReward,
  type Drop,
  battleSetup,
  checkDrops,
  mainKind,
  simulate,
} from '../../game';
import { ApiError, type ScoutRow, loadLive, loadScout, readJson, scoutMovesLeft, unlockStatements } from '../common';
import { randomId } from '../crypto';
import { findWanted } from '../wanted';
import type { AppEnv } from '../env';
import { seasonId, sponsorNames } from '../flags';
import {
  type PlayerRow,
  StaleRevisionError,
  guardStatement,
  loadBoost,
  materialize,
  raidsLeft,
  runGuardedBatch,
  updatePlayerStatement,
} from '../player';
import { LANDMARK_TILES } from '../world';

const LANDMARK_KEYS: ReadonlySet<string> = new Set(LANDMARK_TILES.map((l) => `${l.x},${l.y}`));
import { bumpStatement, remainingCaches } from '../daily';
import { loadDefenseFor, loadLayout, loadLayoutPct, loadPower } from '../power';
import { placedFor } from './bases';
import { loadArmy, saveArmyStatement } from '../army';
import { finishBuilds } from '../builds';
import { loadStars } from './campaign';

export const world = new Hono<AppEnv>();

interface IntelRow {
  target_id: string;
  walls_lvl: number;
  turrets_lvl: number;
  node_core_lvl: number;
  shielded: number;
  core_band: string;
  expires_at: number;
}

type MapBaseRow = Pick<
  PlayerRow,
  'id' | 'display_name' | 'x' | 'y' | 'node_core_lvl' | 'shield_ends_at' | 'newbie_shield_ends_at' | 'is_bot' | 'equipped_skin'
>;

/** GET /api/map: the bases in your sector, your scout, and what you have scouted. Never writes. */
world.get('/map', async (c) => {
  const { live } = await loadLive(c);
  const db = c.env.DB;
  const now = c.var.now;
  const scout = await loadScout(db, live, now);
  const sectorId = live.sector_id;
  const [bases, intel, revenge] = await Promise.all([
    db
      .prepare(
        'SELECT id, display_name, x, y, node_core_lvl, shield_ends_at, newbie_shield_ends_at, is_bot, equipped_skin FROM players WHERE sector_id = ?',
      )
      .bind(sectorId)
      .all<MapBaseRow>(),
    db.prepare('SELECT * FROM scouts_intel WHERE player_id = ? AND expires_at > ?').bind(live.id, now).all<IntelRow>(),
    db
      .prepare(
        "SELECT id, attacker_id FROM raids WHERE defender_id = ? AND winner = 'attacker' AND revenge_used = 0 AND created_at > ?",
      )
      .bind(live.id, now - REVENGE_WINDOW_MS)
      .all<{ id: string; attacker_id: string }>(),
  ]);
  const intelBy = new Map(intel.results.map((i) => [i.target_id, i]));
  const revengeBy = new Map(revenge.results.map((r) => [r.attacker_id, r.id]));
  const range = scoutRange(live.raid_camp_lvl);
  const sponsors = sponsorNames(c.env);
  const caches = await remainingCaches(db, live, scout.period_id, LANDMARK_KEYS);
  const intelIds = [...intelBy.keys()];
  const botIds = new Set(bases.results.filter((b) => b.is_bot === 1).map((b) => b.id));
  const [defBy, myPower] = await Promise.all([
    loadDefenseFor(
      db,
      intelIds.map((id) => {
        const i = intelBy.get(id)!;
        return { id, walls: i.walls_lvl, turrets: i.turrets_lvl, isBot: botIds.has(id) };
      }),
    ),
    loadPower(db, live.id),
  ]);

  return c.json({
    sectorId,
    size: 32,
    you: { id: live.id, home: { x: live.x, y: live.y } },
    scout: { x: scout.x, y: scout.y, movesLeft: scoutMovesLeft(scout) },
    range,
    raidsLeft: raidsLeft(live),
    caches,
    cacheRewardCore: cacheRewardCore(live.node_core_lvl),
    landmarks: sponsors.map((name, i) => ({ name, ...(LANDMARK_TILES[i] as { x: number; y: number }) })),
    bases: bases.results.map((b) => {
      const i = intelBy.get(b.id);
      const isYou = b.id === live.id;
      return {
        id: b.id,
        name: b.display_name,
        x: b.x,
        y: b.y,
        isYou,
        house: b.is_bot === 1,
        skin: b.equipped_skin,
        shielded: isShielded({ newbieShieldEndsAt: b.newbie_shield_ends_at, shieldEndsAt: b.shield_ends_at }, now),
        shieldEndsAt: Math.max(b.shield_ends_at, b.newbie_shield_ends_at) > now ? Math.max(b.shield_ends_at, b.newbie_shield_ends_at) : null,
        inRange: !isYou && manhattan(scout.x, scout.y, b.x, b.y) <= range,
        revengeRaidId: revengeBy.get(b.id) ?? null,
        intel: i
          ? {
              walls: i.walls_lvl,
              turrets: i.turrets_lvl,
              nodeCore: i.node_core_lvl,
              mix: defenseMix(i.walls_lvl, i.turrets_lvl),
              defenseBonusPct: defBy.get(b.id)?.pct ?? 0,
              layoutPct: defBy.get(b.id)?.layout ?? { strike: 0, siege: 0, swarm: 0 },
              stockpile: i.core_band,
              shielded: i.shielded === 1,
              expiresAt: i.expires_at,
              hint: (['strike', 'siege', 'swarm'] as const).map((s) => ({
                stance: s,
                strength: strengthHint(
                  boosted(attackPower(live.raid_camp_lvl, stancePct(s, defenseMix(i.walls_lvl, i.turrets_lvl), false)), myPower.attackPct[s]),
                  boosted(defensePower(i.walls_lvl, i.turrets_lvl), (defBy.get(b.id)?.pct ?? 0) + (defBy.get(b.id)?.layout[s] ?? 0)),
                ),
              })),
            }
          : null,
      };
    }),
  });
});

/** POST /api/scout/move { dir }: one step; scouts any base on or beside the new tile. */
world.post('/scout/move', async (c) => {
  const body = await readJson(c);
  if (!isDirection(body.dir)) throw new ApiError(400, 'bad_direction', 'Move north, south, east or west.');
  const { row, live } = await loadLive(c);
  const db = c.env.DB;
  const now = c.var.now;
  const scout = await loadScout(db, live, now);
  if (scoutMovesLeft(scout) <= 0) {
    throw new ApiError(400, 'no_moves', 'Your scout is out of moves until the daily reset (midnight UTC).');
  }
  const next = step(scout.x, scout.y, body.dir);
  if (!next) throw new ApiError(400, 'edge', 'That is the edge of the sector.');

  const nearby = await db
    .prepare(
      'SELECT * FROM players WHERE sector_id = ? AND id != ? AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?',
    )
    .bind(scout.sector_id, live.id, next.x - 1, next.x + 1, next.y - 1, next.y + 1)
    .all<PlayerRow>();
  const seen = nearby.results.filter((b) => manhattan(next.x, next.y, b.x, b.y) <= 1);
  let fresh = 0;
  if (seen.length > 0) {
    const known = await db
      .prepare(`SELECT target_id FROM scouts_intel WHERE player_id = ? AND expires_at > ? AND target_id IN (${seen.map(() => '?').join(', ')})`)
      .bind(live.id, now, ...seen.map((b) => b.id))
      .all<{ target_id: string }>();
    const knownIds = new Set(known.results.map((k) => k.target_id));
    fresh = seen.filter((b) => !knownIds.has(b.id)).length;
  }

  const moved: ScoutRow = { ...scout, x: next.x, y: next.y, moves_used: scout.moves_used + 1 };
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO scouts (player_id, sector_id, x, y, moves_used, period_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id) DO UPDATE SET x = excluded.x, y = excluded.y, moves_used = excluded.moves_used, period_id = excluded.period_id`,
      )
      .bind(live.id, moved.sector_id, moved.x, moved.y, moved.moves_used, moved.period_id),
    db.prepare('UPDATE players SET scouts_used = ? WHERE id = ?').bind(moved.moves_used, live.id),
  ];
  const bump = bumpStatement(db, live.id, moved.period_id, { moves: 1, scouted: fresh });
  if (bump) statements.push(bump);

  // A signal cache on the new tile (only in your home sector).
  let cache: { core: number; coreKept: number; pulse: number } | null = null;
  if (moved.sector_id === live.sector_id) {
    const open = await remainingCaches(db, live, moved.period_id, LANDMARK_KEYS);
    if (open.some((t) => t.x === next.x && t.y === next.y)) {
      const core = cacheRewardCore(live.node_core_lvl);
      const after = {
        ...live,
        core: fitIntoVault(live.core, core, vaultCapacity(live.vault_lvl)),
        pulse: live.pulse + CACHE_REWARD_PULSE,
        season_pulse: live.season_pulse + CACHE_REWARD_PULSE,
        scouts_used: moved.moves_used,
      };
      cache = { core, coreKept: after.core - live.core, pulse: CACHE_REWARD_PULSE };
      statements.push(
        db
          .prepare('INSERT INTO cache_pickups (player_id, period_id, x, y, created_at) VALUES (?, ?, ?, ?, ?)')
          .bind(live.id, moved.period_id, next.x, next.y, now),
        updatePlayerStatement(db, row, after),
        guardStatement(db),
      );
    }
  }
  for (const b of seen) {
    const t = materialize(b, { now, boost: { producerVhp: null, maxVhp: 1 }, seasonId: seasonId(c.env) });
    statements.push(
      db
        .prepare(
          `INSERT INTO scouts_intel (player_id, target_id, walls_lvl, turrets_lvl, node_core_lvl, shielded, core_band, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(player_id, target_id) DO UPDATE SET walls_lvl = excluded.walls_lvl, turrets_lvl = excluded.turrets_lvl,
             node_core_lvl = excluded.node_core_lvl, shielded = excluded.shielded, core_band = excluded.core_band, expires_at = excluded.expires_at`,
        )
        .bind(
          live.id,
          t.id,
          t.walls_lvl,
          t.turrets_lvl,
          t.node_core_lvl,
          isShielded({ newbieShieldEndsAt: t.newbie_shield_ends_at, shieldEndsAt: t.shield_ends_at }, now) ? 1 : 0,
          coreBand(t.core, vaultCapacity(t.vault_lvl)),
          now + INTEL_MS,
        ),
    );
  }
  try {
    await runGuardedBatch(db, statements);
  } catch (err) {
    if (err instanceof StaleRevisionError || String(err).includes('UNIQUE')) {
      throw new ApiError(409, 'stale', 'Your base changed in another tab. Please try that move again.');
    }
    throw err;
  }
  return c.json({
    ok: true,
    scout: { x: moved.x, y: moved.y, movesLeft: scoutMovesLeft(moved) },
    scouted: seen.map((b) => b.id),
    newlyScouted: fresh,
    cache,
  });
});

export interface ReportBody {
  role: 'attacker' | 'defender';
  raidId: string;
  opponentId: string;
  opponentName: string;
  stance: string;
  revenge: boolean;
  winner: 'attacker' | 'defender';
  attack: number;
  defense: number;
  lootCore: number;
  lootPulse: number;
  defenseRewardCore: number;
  defenderShieldEndsAt: number | null;
  revengeUntil: number | null;
  /** Planned attacks only. */
  stars?: number;
  destruction?: number;
  /** Trophies won (or lost, when negative) by this side. */
  trophies?: number;
  leagueBonusCore?: number;
}

/** Read the client's troop drops. Anything odd is rejected later by checkDrops. */
function parseDrops(raw: unknown[]): Drop[] {
  if (raw.length > 40) throw new ApiError(400, 'bad_drops', 'Too many drops.');
  return raw.map((item) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const d: Drop = { kind: o.kind as Drop['kind'], x: Number(o.x), y: Number(o.y), n: Number(o.n) };
    if (o.at !== undefined && o.at !== null) d.at = Number(o.at);
    return d;
  });
}

function parseBoosts(raw: unknown): Boost[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 4) throw new ApiError(400, 'bad_drops', 'Bad boosts.');
  return raw.map((b) => {
    const o = (b ?? {}) as Record<string, unknown>;
    return { kind: o.kind as Boost['kind'], x: Number(o.x), y: Number(o.y), at: Number(o.at) };
  });
}

export function levelsOf(p: PlayerRow) {
  return {
    node_core: p.node_core_lvl,
    generator: p.generator_lvl,
    vault: p.vault_lvl,
    walls: p.walls_lvl,
    turrets: p.turrets_lvl,
    raid_camp: p.raid_camp_lvl,
    pulse_beacon: p.pulse_beacon_lvl,
  };
}

async function replayRaid(db: D1Database, key: string, attackerId: string) {
  const raid = await db.prepare('SELECT * FROM raids WHERE idempotency_key = ?').bind(key).first<{ id: string; attacker_id: string }>();
  if (!raid) return null;
  if (raid.attacker_id !== attackerId) throw new ApiError(409, 'key_in_use', 'Please try that raid again.');
  const report = await db
    .prepare("SELECT body FROM reports WHERE raid_id = ? AND role = 'attacker'")
    .bind(raid.id)
    .first<{ body: string }>();
  return { ok: true, replayed: true, report: report ? (JSON.parse(report.body) as ReportBody) : null };
}

/**
 * POST /api/raids { defenderId, stance, revengeRaidId?, idempotencyKey }.
 * The ONLY place combat is resolved. The client never sends a winner, loot, or power.
 */
world.post('/raids', async (c) => {
  const body = await readJson(c);
  const db = c.env.DB;
  const now = c.var.now;
  const { defenderId, idempotencyKey } = body;
  const drops = Array.isArray(body.drops) ? parseDrops(body.drops) : null;
  const stance = drops ? mainKind(drops) : body.stance;
  const revengeRaidId = typeof body.revengeRaidId === 'string' ? body.revengeRaidId : null;
  if (typeof defenderId !== 'string' || defenderId === '') throw new ApiError(400, 'bad_target', 'Pick a base to raid.');
  if (!isStance(stance)) throw new ApiError(400, 'bad_stance', 'Pick Strike, Siege or Swarm.');
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    throw new ApiError(400, 'bad_key', 'Missing raid key. Please refresh.');
  }

  const replay = await replayRaid(db, idempotencyKey, c.var.playerId);
  if (replay) return c.json(replay);

  const { row: aRow, live: attacker } = await loadLive(c, true);
  if (defenderId === attacker.id) throw new ApiError(400, 'self', 'You cannot raid your own node.');
  const dStored = await db.prepare('SELECT * FROM players WHERE id = ?').bind(defenderId).first<PlayerRow>();
  if (!dStored) throw new ApiError(404, 'no_target', 'That base is gone.');
  const dBoost = await loadBoost(db, dStored.adopted_producer_id);
  // Their finished upgrades count before you attack.
  const dRow = await finishBuilds(db, dStored, dBoost, now, seasonId(c.env));
  const defender = materialize(dRow, { now, boost: dBoost, seasonId: seasonId(c.env) });

  if (now - aRow.last_raid_req_at < RAID_RATE_LIMIT_MS) throw new ApiError(429, 'slow_down', 'One raid every 2 seconds, please.');
  if (raidsLeft(attacker) <= 0) {
    throw new ApiError(400, 'no_attempts', 'No raids left today. They refill at the daily reset (midnight UTC).');
  }
  if (isShielded({ newbieShieldEndsAt: defender.newbie_shield_ends_at, shieldEndsAt: defender.shield_ends_at }, now)) {
    throw new ApiError(400, 'shielded', 'This node is shielded.', {
      shieldEndsAt: Math.max(defender.newbie_shield_ends_at, defender.shield_ends_at),
    });
  }
  if (isBullying(attacker.node_core_lvl, defender.node_core_lvl)) {
    throw new ApiError(400, 'still_growing', 'That node is still growing. Try a closer match.');
  }
  // The defender must stand in your Wastes, in a zone you have opened.
  const neighbours = defender.sector_id === attacker.sector_id ? await placedFor(db, attacker) : [];
  const placed = neighbours.find((p) => p.base.id === defender.id);
  if (!placed) throw new ApiError(400, 'out_of_range', 'That base is not in your Wastes.');
  if (plotZone(placed.plot) > openGateCount(await loadStars(db, attacker.id))) {
    throw new ApiError(400, 'out_of_range', 'That base is behind a gate you have not opened yet.');
  }

  let revenge = false;
  if (revengeRaidId) {
    const r = await db
      .prepare('SELECT attacker_id, defender_id, winner, revenge_used, created_at FROM raids WHERE id = ?')
      .bind(revengeRaidId)
      .first<{ attacker_id: string; defender_id: string; winner: string; revenge_used: number; created_at: number }>();
    if (
      !r ||
      r.defender_id !== attacker.id ||
      r.attacker_id !== defender.id ||
      r.winner !== 'attacker' ||
      r.revenge_used === 1 ||
      now - r.created_at > REVENGE_WINDOW_MS
    ) {
      throw new ApiError(400, 'no_revenge', 'Revenge is not available for this raid any more.');
    }
    revenge = true;
  }

  const [aPower, dPower, dLayout] = await Promise.all([
    loadPower(db, attacker.id),
    loadPower(db, defender.id),
    loadLayoutPct(db, { id: defender.id, walls: defender.walls_lvl, turrets: defender.turrets_lvl, isBot: dRow.is_bot === 1 }),
  ]);
  const dProtect = protectWithMods(vaultProtectPct(defender.vault_lvl), dPower.protectPct);
  const outcome = resolveRaid({
    attackerRaidCampLevel: attacker.raid_camp_lvl,
    stance,
    revenge,
    defenderWallsLevel: defender.walls_lvl,
    defenderTurretsLevel: defender.turrets_lvl,
    defenderCore: defender.core,
    defenderPulse: defender.pulse,
    defenderProtectPct: dProtect,
    attackBonusPct: aPower.attackPct[stance],
    defenseBonusPct: dPower.defensePct + dLayout[stance],
  });

  // A planned attack: the battle decides the winner, and loot follows how much was destroyed.
  let battle: { setup: BattleSetup; drops: Drop[]; boosts?: Boost[]; endAt?: number } | null = null;
  let stars: number | null = null;
  let destruction: number | null = null;
  let armyBefore: ArmyState | null = null;
  if (drops) {
    const [layout, owned] = await Promise.all([loadLayout(db, defender.id, defender.walls_lvl, defender.turrets_lvl), loadArmy(db, attacker.id, now)]);
    armyBefore = owned;
    const setup = battleSetup({
      layout,
      levels: levelsOf(defender),
      defensePct: dPower.defensePct,
      attackerCampLevel: attacker.raid_camp_lvl,
      attackPct: aPower.attackPct,
      revenge,
      owned: owned.troops,
    });
    const problem = checkDrops(setup, drops);
    if (problem) throw new ApiError(400, 'bad_drops', problem);
    const boosts = parseBoosts(body.boosts);
    const boostProblem = checkBoosts(boosts);
    if (boostProblem) throw new ApiError(400, 'bad_drops', boostProblem);
    const endAt = body.endAt === undefined || body.endAt === null ? undefined : Number(body.endAt);
    if (endAt !== undefined && (!Number.isFinite(endAt) || endAt < 0 || endAt > BATTLE_MAX_S)) throw new ApiError(400, 'bad_drops', 'Bad battle end.');
    const result = simulate(setup, drops, undefined, { boosts, endAt });
    battle = { setup, drops, ...(boosts.length ? { boosts } : {}), ...(endAt !== undefined ? { endAt } : {}) };
    stars = result.stars;
    destruction = result.destruction;
    const unprotectedCore = Math.floor((defender.core * (100 - dProtect)) / 100);
    const unprotectedPulse = Math.floor((defender.pulse * (100 - dProtect)) / 100);
    if (result.stars > 0) {
      outcome.winner = 'attacker';
      outcome.lootCore = Math.floor((Math.min(200 * attacker.raid_camp_lvl, Math.floor((unprotectedCore * 20) / 100)) * result.destruction) / 100);
      outcome.lootPulse = Math.floor((Math.min(10 * attacker.raid_camp_lvl, Math.floor((unprotectedPulse * 8) / 100)) * result.destruction) / 100);
      outcome.defenseRewardCore = 0;
    } else {
      outcome.winner = 'defender';
      outcome.lootCore = 0;
      outcome.lootPulse = 0;
      outcome.defenseRewardCore = defenseReward(defender.walls_lvl, defender.turrets_lvl);
    }
  }

  // Rookie retry: a new player's lost raid on a computer outpost does not use the attempt.
  const refunded = outcome.winner === 'defender' && dRow.is_bot === 1 && isRookie(attacker.created_at, now);
  // Outposts always pay a fair amount when beaten (never taken from a real player).
  if (outcome.winner === 'attacker' && dRow.is_bot === 1) {
    outcome.lootCore = Math.min(defender.core, boosted(Math.max(outcome.lootCore, outpostLootFloor(attacker.raid_camp_lvl)), aPower.salvagePct));
  }

  const a: PlayerRow = {
    ...attacker,
    raids_used: attacker.raids_used + (refunded ? 0 : 1),
    last_raid_req_at: now,
    shield_ends_at: shieldAfterAttacking(attacker.shield_ends_at, now),
  };
  const d: PlayerRow = { ...defender };
  let defenderShield: number | null = null;
  if (outcome.winner === 'attacker') {
    a.core += outcome.lootCore;
    a.pulse += outcome.lootPulse;
    a.season_pulse += outcome.lootPulse;
    a.first_raid_win = 1;
    d.core -= outcome.lootCore;
    d.pulse -= outcome.lootPulse;
    d.season_pulse = Math.max(0, d.season_pulse - outcome.lootPulse);
    d.shield_ends_at = now + (d.is_bot === 1 ? OUTPOST_SHIELD_MS : RAID_SHIELD_MS);
    defenderShield = d.shield_ends_at;
  } else {
    d.core = fitIntoVault(d.core, outcome.defenseRewardCore, vaultCapacity(d.vault_lvl));
    d.first_defense_win = 1;
  }

  // Wanted bounty: beat the nearby node with the most raid wins this week. Paid by the game, once a day per target.
  let bounty = 0;
  const bountyDay = periodDay(a.period_id);
  if (outcome.winner === 'attacker') {
    const wanted = await findWanted(db, neighbours.map((p) => p.base.id), weekStartMs(now));
    if (wanted?.id === d.id) {
      const had = await db
        .prepare("SELECT 1 AS x FROM world_claims WHERE player_id = ? AND day = ? AND kind = 'bounty' AND key = ?")
        .bind(a.id, bountyDay, d.id)
        .first();
      if (!had) {
        const before = a.core;
        a.core = fitIntoVault(a.core, wantedBounty(a.node_core_lvl), vaultCapacity(a.vault_lvl));
        bounty = Math.max(0, a.core - before);
        if (bounty === 0) bounty = -1; // claimed, but the Vault was full
      }
    }
  }

  // Trophies and the league bonus (planned attacks only). Outposts give half the trophies and never lose any.
  let aTrophies = 0;
  let dTrophies = 0;
  let bonusCore = 0;
  if (stars !== null) {
    const tc = trophyChange(stars, attacker.trophies ?? 0, d.is_bot === 1 ? attacker.trophies ?? 0 : defender.trophies ?? 0);
    aTrophies = d.is_bot === 1 && tc.attacker > 0 ? Math.max(1, Math.floor(tc.attacker / 2)) : tc.attacker;
    dTrophies = d.is_bot === 1 ? 0 : tc.defender;
    a.trophies = Math.max(0, (a.trophies ?? 0) + aTrophies);
    a.best_trophies = Math.max(a.best_trophies ?? 0, a.trophies);
    d.trophies = Math.max(0, (d.trophies ?? 0) + dTrophies);
    if (outcome.winner === 'attacker') {
      const before = a.core;
      a.core = fitIntoVault(a.core, leagueBonus(attacker.trophies ?? 0, outcome.lootCore), vaultCapacity(a.vault_lvl));
      bonusCore = a.core - before;
    }
  }

  const raidId = randomId(12);
  const common = {
    raidId,
    stance,
    revenge,
    winner: outcome.winner,
    attack: outcome.attack,
    defense: outcome.defense,
    lootCore: outcome.lootCore,
    lootPulse: outcome.lootPulse,
    defenseRewardCore: d.core - defender.core > 0 ? d.core - defender.core : 0,
    defenderShieldEndsAt: defenderShield,
    ...(stars !== null ? { stars, destruction: destruction ?? 0 } : {}),
  };
  const attackerReport: ReportBody = {
    ...common,
    role: 'attacker',
    opponentId: d.id,
    opponentName: d.display_name,
    revengeUntil: null,
    ...(stars !== null ? { trophies: aTrophies, leagueBonusCore: bonusCore } : {}),
  };
  const defenderReport: ReportBody = {
    ...common,
    role: 'defender',
    opponentId: a.id,
    opponentName: a.display_name,
    revengeUntil: outcome.winner === 'attacker' ? now + REVENGE_WINDOW_MS : null,
    ...(stars !== null ? { trophies: dTrophies } : {}),
  };

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO raids (id, attacker_id, defender_id, stance, revenge, revenge_for_raid_id, idempotency_key, period_id,
           attack, defense, winner, loot_core, loot_pulse, defense_reward_core, defender_shield_ends_at, created_at, stars, destruction, battle, trophies)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        raidId,
        a.id,
        d.id,
        stance,
        revenge ? 1 : 0,
        revengeRaidId,
        idempotencyKey,
        a.period_id,
        outcome.attack,
        outcome.defense,
        outcome.winner,
        outcome.lootCore,
        outcome.lootPulse,
        common.defenseRewardCore,
        defenderShield ?? 0,
        now,
        stars,
        destruction,
        battle ? JSON.stringify(battle) : null,
        stars !== null ? aTrophies : null,
      ),
    updatePlayerStatement(db, aRow, a),
    guardStatement(db),
    updatePlayerStatement(db, dRow, d),
    guardStatement(db),
    db
      .prepare('INSERT INTO reports (id, player_id, raid_id, role, unread, body, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .bind(randomId(12), a.id, raidId, 'attacker', JSON.stringify(attackerReport), now),
    ...unlockStatements(db, a, now),
  ];
  if (d.is_bot !== 1) {
    statements.push(
      db
        .prepare('INSERT INTO reports (id, player_id, raid_id, role, unread, body, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
        .bind(randomId(12), d.id, raidId, 'defender', JSON.stringify(defenderReport), now),
      ...unlockStatements(db, d, now),
    );
  }
  const won = outcome.winner === 'attacker';
  const bump = bumpStatement(db, a.id, a.period_id, {
    raids: 1,
    wins: won ? 1 : 0,
    counter_wins: won && isCounterStance(outcome, revenge) ? 1 : 0,
  });
  if (bump) statements.push(bump);
  if (bounty !== 0) {
    statements.push(
      db.prepare("INSERT INTO world_claims (player_id, day, kind, key, at) VALUES (?, ?, 'bounty', ?, ?)").bind(a.id, bountyDay, d.id, now),
    );
  }
  // Troops dropped are spent, win or lose (a rookie retry gives them back).
  if (armyBefore && drops && !refunded) {
    const used = { strike: 0, siege: 0, swarm: 0 };
    for (const dr of drops) used[dr.kind] += dr.n;
    statements.push(saveArmyStatement(db, a.id, spendTroops(armyBefore, used), now));
  }
  if (revengeRaidId) {
    statements.push(db.prepare('UPDATE raids SET revenge_used = 1 WHERE id = ? AND revenge_used = 0').bind(revengeRaidId), guardStatement(db));
  }

  try {
    await runGuardedBatch(db, statements);
  } catch (err) {
    if (String(err).includes('UNIQUE') && String(err).includes('idempotency_key')) {
      const again = await replayRaid(db, idempotencyKey, a.id);
      if (again) return c.json(again);
    }
    if (err instanceof StaleRevisionError) {
      throw new ApiError(409, 'stale', 'Something changed while the raid was sent. Nothing was spent. Please try again.');
    }
    throw err;
  }
  return c.json({ ok: true, replayed: false, report: attackerReport, refunded, bounty: Math.max(0, bounty), battle, revision: aRow.revision + 1 });
});

/** GET /api/raids/plan/:defenderId: their base and your army, so you can plan where to drop troops. Never writes. */
world.get('/raids/plan/:defenderId', async (c) => {
  const db = c.env.DB;
  const { live: attacker } = await loadLive(c);
  const id = c.req.param('defenderId');
  const neighbours = await placedFor(db, attacker);
  const placed = neighbours.find((p) => p.base.id === id);
  if (!placed) throw new ApiError(404, 'out_of_range', 'That base is not in your Wastes.');
  const d = placed.base;
  const [aPower, dPower, layout, owned] = await Promise.all([
    loadPower(db, attacker.id),
    loadPower(db, d.id),
    loadLayout(db, d.id, d.walls_lvl, d.turrets_lvl),
    loadArmy(db, attacker.id, c.var.now),
  ]);
  const setup = battleSetup({
    owned: owned.troops,
    layout,
    levels: levelsOf(d),
    defensePct: dPower.defensePct,
    attackerCampLevel: attacker.raid_camp_lvl,
    attackPct: aPower.attackPct,
    revenge: c.req.query('revenge') === '1',
  });
  return c.json({ name: d.display_name, setup });
});

/** GET /api/raids/:id/battle: the battle to watch again, for the attacker or the defender. Never writes. */
world.get('/raids/:id/battle', async (c) => {
  const row = await c.env.DB.prepare('SELECT attacker_id, defender_id, battle FROM raids WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ attacker_id: string; defender_id: string; battle: string | null }>();
  if (!row || (row.attacker_id !== c.var.playerId && row.defender_id !== c.var.playerId)) throw new ApiError(404, 'no_raid', 'That raid is gone.');
  return c.json({ battle: row.battle ? (JSON.parse(row.battle) as { setup: BattleSetup; drops: Drop[]; boosts?: Boost[]; endAt?: number }) : null });
});

/** GET /api/reports: newest first. Never writes. */
world.get('/reports', async (c) => {
  const res = await c.env.DB.prepare(
    'SELECT id, raid_id, role, unread, body, created_at FROM reports WHERE player_id = ? ORDER BY created_at DESC LIMIT 50',
  )
    .bind(c.var.playerId)
    .all<{ id: string; raid_id: string; role: string; unread: number; body: string; created_at: number }>();
  const revengeOpen = await c.env.DB.prepare(
    "SELECT id FROM raids WHERE defender_id = ? AND winner = 'attacker' AND revenge_used = 0 AND created_at > ?",
  )
    .bind(c.var.playerId, c.var.now - REVENGE_WINDOW_MS)
    .all<{ id: string }>();
  const open = new Set(revengeOpen.results.map((r) => r.id));
  return c.json({
    reports: res.results.map((r) => ({
      id: r.id,
      unread: r.unread === 1,
      createdAt: r.created_at,
      revengeAvailable: r.role === 'defender' && open.has(r.raid_id),
      ...(JSON.parse(r.body) as ReportBody),
    })),
  });
});

world.post('/reports/:id/read', async (c) => {
  await c.env.DB.prepare('UPDATE reports SET unread = 0 WHERE id = ? AND player_id = ? AND unread = 1')
    .bind(c.req.param('id'), c.var.playerId)
    .run();
  return c.json({ ok: true });
});
