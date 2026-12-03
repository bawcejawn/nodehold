// The Wastes: node gyms (the campaign) and daily data shards. Player versus
// environment only: nothing here is taken from any player.
import { Hono } from 'hono';
import {
  CAMPAIGN_ENERGY_MAX,
  CAMPAIGN_STAGES,
  SHARDS_PER_DAY,
  ZONE_COUNT,
  campaignEnergy,
  campaignReward,
  campaignStage,
  fitIntoVault,
  isCampaignStage,
  openGateCount,
  periodDay,
  gymSetup,
  shardRewardCore,
  shardSpots,
  spendCampaignEnergy,
  stageUnlocked,
  vaultCapacity,
  zoneOf,
  boosted,
  STRAYS_PER_DAY,
  type UnitKind,
  UNITS,
  WARDEN_DROPS,
  strayKind,
  straySpots,
  primeStray,
  GOLD_SHARD_MULT,
  HUNTER_COOLDOWN_MS,
  hunterPenalty,
  isGoldShard,
  protectWithMods,
  vaultProtectPct,
  withEventBonus,
  worldEventFor,
  EMP_GRACE_MS,
  EMP_MS,
  empSpots,
  hunterBounty,
  hunterRoutes,
} from '../../game';
import { playBattle } from '../battleinput';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import { grantUnitStatement, loadPower, loadUnits } from '../power';
import { bumpStatement } from '../daily';
import type { AppEnv } from '../env';
import { checkReach } from '../reach';
import { StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';

export const campaign = new Hono<AppEnv>();

export async function loadStars(db: D1Database, playerId: string): Promise<Map<number, number>> {
  const res = await db.prepare('SELECT stage, stars FROM campaign_progress WHERE player_id = ?').bind(playerId).all<{ stage: number; stars: number }>();
  return new Map(res.results.map((r) => [r.stage, r.stars]));
}

async function loadEnergy(db: D1Database, playerId: string): Promise<{ energy: number; at: number } | null> {
  return db.prepare('SELECT energy, at FROM campaign_energy WHERE player_id = ?').bind(playerId).first<{ energy: number; at: number }>();
}

async function loadShardsTaken(db: D1Database, playerId: string, periodId: string): Promise<Set<number>> {
  const res = await db.prepare('SELECT idx FROM world_shards WHERE player_id = ? AND period_id = ?').bind(playerId, periodId).all<{ idx: number }>();
  return new Set(res.results.map((r) => r.idx));
}

async function loadStraysTaken(db: D1Database, playerId: string, periodId: string): Promise<Set<number>> {
  const res = await db.prepare('SELECT idx FROM stray_pickups WHERE player_id = ? AND period_id = ?').bind(playerId, periodId).all<{ idx: number }>();
  return new Set(res.results.map((r) => r.idx));
}

async function loadClaims(db: D1Database, playerId: string, day: number) {
  const res = await db.prepare('SELECT kind, key, at FROM world_claims WHERE player_id = ? AND day = ?').bind(playerId, day).all<{ kind: string; key: string; at: number }>();
  return res.results;
}

const stale = (err: unknown) => err instanceof StaleRevisionError || String(err).includes('UNIQUE');

/** GET /api/campaign: every gym with your stars, your energy and today's shards. */
campaign.get('/campaign', async (c) => {
  const db = c.env.DB;
  const { live } = await loadLive(c);
  const [stars, saved, taken, power, straysTaken] = await Promise.all([
    loadStars(db, live.id),
    loadEnergy(db, live.id),
    loadShardsTaken(db, live.id, live.period_id),
    loadPower(db, live.id),
    loadStraysTaken(db, live.id, live.period_id),
  ]);
  const energy = campaignEnergy(saved, c.var.now);
  const openGates = openGateCount(stars);
  const shards = shardSpots(periodDay(live.period_id))
    .map((p, index) => ({ index, x: p.x, y: p.y, gold: isGoldShard(periodDay(live.period_id), index) }))
    .filter((s) => !taken.has(s.index));
  const day = periodDay(live.period_id);
  const strays = straySpots(day)
    .map((p, index) => ({ index, x: p.x, y: p.y, kind: strayKind(day, index), prime: primeStray(day) === index }))
    .filter((s) => !straysTaken.has(s.index));
  const claims = await loadClaims(db, live.id, day);
  const emps = empSpots(day)
    .map((p, zone) => ({ zone, x: p.x, y: p.y }))
    .filter((e) => !claims.some((cl) => cl.kind === 'emp' && cl.key === String(e.zone)));
  const zapped = claims.filter((cl) => cl.kind === 'zap').map((cl) => cl.key);
  const stages = [];
  for (let s = 1; s <= CAMPAIGN_STAGES; s++) {
    const st = campaignStage(s);
    stages.push({ ...st, stars: stars.get(s) ?? 0, unlocked: stageUnlocked(s, stars) });
  }
  return c.json({
    stages,
    energy: energy.energy,
    energyMax: CAMPAIGN_ENERGY_MAX,
    nextEnergyAt: energy.nextAt,
    openGates,
    zones: ZONE_COUNT,
    shards,
    strays,
    emps,
    zapped,
    shardCore: withEventBonus(boosted(shardRewardCore(live.node_core_lvl), power.salvagePct), worldEventFor(day).shardPct),
    raidCampLevel: live.raid_camp_lvl,
    attackPct: power.attackPct,
    salvagePct: power.salvagePct,
  });
});

/** GET /api/campaign/:stage/plan: the gym's base and the full camp it lends you. Never writes. */
campaign.get('/campaign/:stage/plan', async (c) => {
  const stage = Number(c.req.param('stage'));
  if (!isCampaignStage(stage)) throw new ApiError(404, 'no_stage', 'There is no gym with that number.');
  const { live } = await loadLive(c);
  const power = await loadPower(c.env.DB, live.id);
  return c.json({ setup: gymSetup(stage, live.raid_camp_lvl, power.attackPct) });
});

/**
 * POST /api/campaign/:stage/attack { drops, boosts, endAt, revision }: a troop-drop battle against the gym.
 * The gym lends you a full camp, so your own army is not spent. A win spends one energy
 * and pays for every new star; a loss is free.
 */
campaign.post('/campaign/:stage/attack', async (c) => {
  const stage = Number(c.req.param('stage'));
  if (!isCampaignStage(stage)) throw new ApiError(404, 'no_stage', 'There is no gym with that number.');
  const body = await readJson(c);
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const [stars, saved, power, units] = await Promise.all([loadStars(db, live.id), loadEnergy(db, live.id), loadPower(db, live.id), loadUnits(db, live.id)]);
  if (!stageUnlocked(stage, stars)) throw new ApiError(400, 'locked', 'Beat the gym before this one first.');
  const old = stars.get(stage) ?? 0;
  if (old >= 3) throw new ApiError(400, 'maxed', 'You already have all 3 stars here.');
  const before = campaignEnergy(saved, now);
  if (before.energy <= 0) {
    throw new ApiError(400, 'no_energy', 'Out of gym energy. One comes back every 20 minutes.', { nextEnergyAt: before.nextAt });
  }
  // A troop-drop battle against the gym's base, with the full camp it lends you.
  const played = playBattle(gymSetup(stage, live.raid_camp_lvl, power.attackPct), body);
  const outcome = { winner: played.result.stars > 0 ? ('attacker' as const) : ('defender' as const), stars: played.result.stars };
  const base = {
    ok: true,
    stage,
    winner: outcome.winner,
    stars: outcome.stars,
    destruction: played.result.destruction,
  };
  if (outcome.winner !== 'attacker') {
    return c.json({ ...base, bestStars: old, rewardCore: 0, coreKept: 0, rewardPulse: 0, energy: before.energy, nextEnergyAt: before.nextAt, revision: row.revision });
  }
  const spent = spendCampaignEnergy(saved, now);
  if (!spent) throw new ApiError(400, 'no_energy', 'Out of gym energy.');
  const best = Math.max(old, outcome.stars);
  const base0 = campaignReward(stage, old, best);
  const reward = { core: withEventBonus(boosted(base0.core, power.salvagePct), worldEventFor(periodDay(live.period_id)).gymPct), pulse: base0.pulse };
  // A warden drops a unit the first time it falls.
  const drop: UnitKind | null = stage % 10 === 0 && old === 0 ? (WARDEN_DROPS[stage / 10 - 1] ?? null) : null;
  const after = {
    ...live,
    core: fitIntoVault(live.core, reward.core, vaultCapacity(live.vault_lvl)),
    pulse: live.pulse + reward.pulse,
    season_pulse: live.season_pulse + reward.pulse,
  };
  const energyStmt = saved
    ? db.prepare('UPDATE campaign_energy SET energy = ?, at = ? WHERE player_id = ? AND energy = ? AND at = ?').bind(spent.energy, spent.at, live.id, saved.energy, saved.at)
    : db.prepare('INSERT INTO campaign_energy (player_id, energy, at) VALUES (?, ?, ?)').bind(live.id, spent.energy, spent.at);
  try {
    await runGuardedBatch(db, [
      energyStmt,
      guardStatement(db),
      db
        .prepare(
          `INSERT INTO campaign_progress (player_id, stage, stars, at) VALUES (?, ?, ?, ?)
           ON CONFLICT(player_id, stage) DO UPDATE SET stars = excluded.stars, at = excluded.at WHERE campaign_progress.stars = ?`,
        )
        .bind(live.id, stage, best, now, old),
      guardStatement(db),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
      ...(drop ? [grantUnitStatement(db, live.id, drop, units)] : []),
    ]);
  } catch (err) {
    if (stale(err)) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  const energy = campaignEnergy(spent, now);
  return c.json({
    ...base,
    bestStars: best,
    rewardCore: reward.core,
    coreKept: after.core - live.core,
    rewardPulse: reward.pulse,
    unit: drop ? { kind: drop, name: UNITS[drop].name } : null,
    energy: energy.energy,
    nextEnergyAt: energy.nextAt,
    revision: row.revision + 1,
  });
});

/** POST /api/world/shards/:index/collect { revision }: pick up one of today's data shards. */
campaign.post('/world/shards/:index/collect', async (c) => {
  const index = Number(c.req.param('index'));
  if (!Number.isInteger(index) || index < 0 || index >= SHARDS_PER_DAY) throw new ApiError(404, 'no_shard', 'There is no shard there.');
  const body = await readJson(c);
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const spot = shardSpots(periodDay(live.period_id))[index];
  if (!spot) throw new ApiError(404, 'no_shard', 'There is no shard there.');
  const [stars, power] = await Promise.all([loadStars(db, live.id), loadPower(db, live.id)]);
  if (zoneOf(spot.y) > openGateCount(stars)) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  const reach = await checkReach(db, live.id, spot, c.var.now);
  const gold = isGoldShard(periodDay(live.period_id), index);
  const core = withEventBonus(boosted(shardRewardCore(live.node_core_lvl), power.salvagePct), worldEventFor(periodDay(live.period_id)).shardPct) * (gold ? GOLD_SHARD_MULT : 1);
  const after = { ...live, core: fitIntoVault(live.core, core, vaultCapacity(live.vault_lvl)) };
  try {
    await runGuardedBatch(db, [
      db.prepare('INSERT INTO world_shards (player_id, period_id, idx) VALUES (?, ?, ?)').bind(live.id, live.period_id, index),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
      reach,
      // The "moves" counter now counts shards picked up (the old scout walk is gone).
      ...[bumpStatement(db, live.id, live.period_id, { moves: 1 })].filter((x): x is D1PreparedStatement => x !== null),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(400, 'taken', 'You already picked up this shard today.');
    if (stale(err)) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  return c.json({ ok: true, core, coreKept: after.core - live.core, revision: row.revision + 1 });
});

/** POST /api/world/strays/:index/recruit: a stray unit joins you (or adds a copy). Free, once per day per spot. */
campaign.post('/world/strays/:index/recruit', async (c) => {
  const index = Number(c.req.param('index'));
  if (!Number.isInteger(index) || index < 0 || index >= STRAYS_PER_DAY) throw new ApiError(404, 'no_stray', 'There is no unit there.');
  const db = c.env.DB;
  const { live } = await loadLive(c);
  const day = periodDay(live.period_id);
  const spot = straySpots(day)[index];
  if (!spot) throw new ApiError(404, 'no_stray', 'There is no unit there.');
  const [stars, units] = await Promise.all([loadStars(db, live.id), loadUnits(db, live.id)]);
  if (zoneOf(spot.y) > openGateCount(stars)) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  const reach = await checkReach(db, live.id, spot, c.var.now);
  const kind = strayKind(day, index);
  const prime = primeStray(day) === index;
  try {
    await db.batch([
      db.prepare('INSERT INTO stray_pickups (player_id, period_id, idx) VALUES (?, ?, ?)').bind(live.id, live.period_id, index),
      reach,
      grantUnitStatement(db, live.id, kind, units),
      ...(prime ? [db.prepare('INSERT OR IGNORE INTO unit_primes (player_id, kind, at) VALUES (?, ?, ?)').bind(live.id, kind, c.var.now)] : []),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(400, 'taken', 'That unit already joined you today.');
    throw err;
  }
  const had = units.find((u) => u.kind === kind);
  return c.json({ ok: true, kind, name: UNITS[kind].name, isNew: !had, prime });
});

/**
 * POST /api/world/caught { zone }: a Glitch hunter caught you. You drop a little Core (never your safe share)
 * and stay where you are.
 * Once every 20 seconds at most.
 */
campaign.post('/world/caught', async (c) => {
  const body = await readJson(c);
  const zone = Number(body.zone);
  if (!Number.isInteger(zone) || zone < 0 || zone >= ZONE_COUNT) throw new ApiError(400, 'bad_zone', 'Unknown zone.');
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  const [stars, power, last] = await Promise.all([
    loadStars(db, live.id),
    loadPower(db, live.id),
    db.prepare('SELECT at FROM hunter_hits WHERE player_id = ?').bind(live.id).first<{ at: number }>(),
  ]);
  if (zone > openGateCount(stars)) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  if (last && now - last.at < HUNTER_COOLDOWN_MS) return c.json({ ok: true, lost: 0, cooldown: true });
  const safe = Math.floor((live.core * protectWithMods(vaultProtectPct(live.vault_lvl), power.protectPct)) / 100);
  const lost = Math.max(0, Math.min(live.core - safe, hunterPenalty(zone, live.node_core_lvl)));
  const after = { ...live, core: live.core - lost };
  try {
    await runGuardedBatch(db, [
      db
        .prepare('INSERT INTO hunter_hits (player_id, at) VALUES (?, ?) ON CONFLICT(player_id) DO UPDATE SET at = excluded.at WHERE hunter_hits.at <= ?')
        .bind(live.id, now, now - HUNTER_COOLDOWN_MS),
      guardStatement(db),
      updatePlayerStatement(db, row, after),
    ]);
  } catch (err) {
    if (stale(err)) return c.json({ ok: true, lost: 0, cooldown: true });
    throw err;
  }
  return c.json({ ok: true, lost, cooldown: false, revision: row.revision + 1 });
});

/** POST /api/world/emp { zone }: grab today's EMP spike in a zone. Hunters there run from you for a few seconds. */
campaign.post('/world/emp', async (c) => {
  const body = await readJson(c);
  const zone = Number(body.zone);
  if (!Number.isInteger(zone) || zone < 0 || zone >= ZONE_COUNT) throw new ApiError(400, 'bad_zone', 'Unknown zone.');
  const db = c.env.DB;
  const now = c.var.now;
  const { live } = await loadLive(c);
  const stars = await loadStars(db, live.id);
  if (zone > openGateCount(stars)) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  const day = periodDay(live.period_id);
  const spot = empSpots(day)[zone];
  if (!spot) throw new ApiError(404, 'no_emp', 'There is no EMP spike in that zone today.');
  const reach = await checkReach(db, live.id, spot, now);
  const [res] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO world_claims (player_id, day, kind, key, at) VALUES (?, ?, 'emp', ?, ?)").bind(live.id, day, String(zone), now),
    reach,
  ]);
  if ((res?.meta.changes ?? 0) === 0) throw new ApiError(400, 'taken', 'You already used this zone\'s EMP today.');
  return c.json({ ok: true, until: now + EMP_MS });
});

/** POST /api/world/zap { hunterId }: touch a hunter while your EMP is live. Pays a bounty once per hunter per day. */
campaign.post('/world/zap', async (c) => {
  const body = await readJson(c);
  const hunterId = String(body.hunterId ?? '');
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  const day = periodDay(live.period_id);
  const route = hunterRoutes(day).find((r) => r.id === hunterId);
  if (!route) throw new ApiError(404, 'no_hunter', 'There is no hunter like that today.');
  const [stars, emp] = await Promise.all([
    loadStars(db, live.id),
    db.prepare("SELECT at FROM world_claims WHERE player_id = ? AND day = ? AND kind = 'emp' AND key = ?").bind(live.id, day, String(route.zone)).first<{ at: number }>(),
  ]);
  if (route.zone > openGateCount(stars)) throw new ApiError(400, 'locked', 'That zone is still behind a gate.');
  if (!emp || now - emp.at > EMP_MS + EMP_GRACE_MS) throw new ApiError(400, 'no_emp', 'Your EMP has worn off.');
  const core = hunterBounty(route.zone, live.node_core_lvl);
  const after = { ...live, core: fitIntoVault(live.core, core, vaultCapacity(live.vault_lvl)) };
  try {
    await runGuardedBatch(db, [
      db.prepare("INSERT INTO world_claims (player_id, day, kind, key, at) VALUES (?, ?, 'zap', ?, ?)").bind(live.id, day, hunterId, now),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(400, 'taken', 'You already zapped that hunter today.');
    if (stale(err)) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  return c.json({ ok: true, core, coreKept: after.core - live.core, revision: row.revision + 1 });
});
