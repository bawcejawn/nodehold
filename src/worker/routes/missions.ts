import { type Context, Hono } from 'hono';
import {
  DRILL_REWARD_CORE,
  INTRO_REWARD_CORE,
  BUILDING_TYPES,
  nodeRank,
  pendingRanks,
  rankRewardCore,
  rankRewardPulse,
  OVERCLOCK_COOLDOWN_MS,
  checkClaim,
  fitIntoVault,
  generatorCorePerHour,
  isStance,
  periodDay,
  withEventBonus,
  worldEventFor,
  resolveDrill,
  vaultCapacity,
  MODS,
  isModBuilding,
  STARTER_UNITS,
} from '../../game';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import { loadDaily, loadDrillDone, loadMilestones, loadOverclockAt } from '../daily';
import { grantUnitStatement, loadPower } from '../power';
import { levelOf } from '../view';
import type { AppEnv } from '../env';
import { StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';

export const missions = new Hono<AppEnv>();

/** POST /api/missions/:index/claim { revision }. Index 0..3 is a mission, 4 is the all-done bonus. */
missions.post('/missions/:index/claim', async (c) => {
  const index = Number(c.req.param('index'));
  const body = await readJson(c);
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const daily = await loadDaily(db, live.id, live.period_id);
  const check = checkClaim(periodDay(live.period_id), daily.counters, daily.claimedMask, index, live.node_core_lvl);
  if (!check.ok) {
    const messages = {
      unknown: 'There is no mission with that number.',
      not_done: 'Finish the mission first.',
      claimed: 'You already collected this reward.',
    } as const;
    throw new ApiError(400, check.reason, messages[check.reason]);
  }
  const cap = vaultCapacity(live.vault_lvl);
  const after = {
    ...live,
    core: fitIntoVault(live.core, check.core, cap),
    pulse: live.pulse + check.pulse,
    season_pulse: live.season_pulse + check.pulse,
  };
  try {
    await runGuardedBatch(db, [
      db
        .prepare(
          'UPDATE daily_progress SET claimed_mask = claimed_mask | ? WHERE player_id = ? AND period_id = ? AND (claimed_mask & ?) = 0',
        )
        .bind(check.bit, live.id, live.period_id, check.bit),
      guardStatement(db),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  return c.json({
    ok: true,
    core: check.core,
    coreKept: after.core - live.core,
    pulse: check.pulse,
    revision: row.revision + 1,
  });
});

/**
 * POST /api/drill { stance, revision }: a training raid against a practice target.
 * Uses the real combat math. The first win pays a one-time reward; nothing else is saved.
 */
missions.post('/drill', async (c) => {
  const body = await readJson(c);
  if (!isStance(body.stance)) throw new ApiError(400, 'bad_stance', 'Pick Strike, Siege or Swarm.');
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  const outcome = resolveDrill(live.raid_camp_lvl, body.stance, (await loadPower(db, live.id)).attackPct[body.stance]);
  const already = await loadDrillDone(db, live.id);
  let rewardCore = 0;
  if (outcome.winner === 'attacker' && !already) {
    checkRevision(body, row, false);
    const after = { ...live, core: fitIntoVault(live.core, DRILL_REWARD_CORE, vaultCapacity(live.vault_lvl)) };
    rewardCore = after.core - live.core;
    try {
      await runGuardedBatch(db, [
        db.prepare('INSERT INTO tutorial (player_id, drill_won_at) VALUES (?, ?) ON CONFLICT(player_id) DO NOTHING').bind(live.id, c.var.now),
        guardStatement(db),
        updatePlayerStatement(db, row, after),
        guardStatement(db),
      ]);
    } catch (err) {
      if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
      throw err;
    }
  }
  return c.json({
    ok: true,
    winner: outcome.winner,
    stance: body.stance,
    mix: outcome.mix,
    attack: outcome.attack,
    defense: outcome.defense,
    walls: 2 * live.raid_camp_lvl,
    turrets: 0,
    rewardCore,
    firstWin: outcome.winner === 'attacker' && !already,
  });
});

/** POST /api/overclock { revision }: collect one hour of Generator output now, once every 3 hours. */
missions.post('/overclock', async (c) => {
  const body = await readJson(c);
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const last = await loadOverclockAt(db, live.id);
  if (now - last < OVERCLOCK_COOLDOWN_MS) {
    throw new ApiError(400, 'not_ready', 'Overclock is still cooling down.', { readyAt: last + OVERCLOCK_COOLDOWN_MS });
  }
  const core = withEventBonus(generatorCorePerHour(live.generator_lvl), worldEventFor(periodDay(live.period_id)).overclockPct);
  const after = { ...live, core: fitIntoVault(live.core, core, vaultCapacity(live.vault_lvl)) };
  try {
    await runGuardedBatch(db, [
      db
        .prepare(
          `INSERT INTO timers (player_id, overclock_at) VALUES (?, ?)
           ON CONFLICT(player_id) DO UPDATE SET overclock_at = excluded.overclock_at WHERE timers.overclock_at <= ?`,
        )
        .bind(live.id, now, now - OVERCLOCK_COOLDOWN_MS),
      guardStatement(db),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  return c.json({ ok: true, core, coreKept: after.core - live.core, readyAt: now + OVERCLOCK_COOLDOWN_MS, revision: row.revision + 1 });
});

async function payMilestones(
  c: Context<AppEnv>,
  keys: string[],
  core: number,
  pulse: number,
  row: Awaited<ReturnType<typeof loadLive>>['row'],
  live: Awaited<ReturnType<typeof loadLive>>['live'],
  extra: D1PreparedStatement[] = [],
) {
  const db = c.env.DB;
  const after = {
    ...live,
    core: fitIntoVault(live.core, core, vaultCapacity(live.vault_lvl)),
    pulse: live.pulse + pulse,
    season_pulse: live.season_pulse + pulse,
  };
  try {
    await runGuardedBatch(db, [
      ...keys.map((k) => db.prepare('INSERT INTO milestones (player_id, key, at) VALUES (?, ?, ?)').bind(live.id, k, c.var.now)),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
      ...extra,
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError || String(err).includes('UNIQUE')) {
      throw new ApiError(409, 'stale', 'That was already collected. Refreshing.');
    }
    throw err;
  }
  return { core, coreKept: after.core - live.core, pulse, revision: row.revision + 1 };
}

/** POST /api/intro/claim: the one-time reward for the opening defense. */
missions.post('/intro/claim', async (c) => {
  const { row, live } = await loadLive(c, true);
  const done = await loadMilestones(c.env.DB, live.id);
  if (done.has('intro')) throw new ApiError(400, 'claimed', 'You already collected this reward.');
  // Every new node starts with a raider and a defender.
  const starters = STARTER_UNITS.map((k) => grantUnitStatement(c.env.DB, live.id, k, []));
  return c.json({ ok: true, units: STARTER_UNITS, ...(await payMilestones(c, ['intro'], INTRO_REWARD_CORE, 0, row, live, starters)) });
});

/** POST /api/rank/claim: collect every Node Rank reward reached so far. */
missions.post('/rank/claim', async (c) => {
  const { row, live } = await loadLive(c, true);
  const done = await loadMilestones(c.env.DB, live.id);
  const levels = Object.fromEntries(BUILDING_TYPES.map((t) => [t, levelOf(live, t)])) as Parameters<typeof nodeRank>[0];
  const pending = pendingRanks(nodeRank(levels), done);
  if (pending.length === 0) throw new ApiError(400, 'nothing', 'No rank rewards waiting. Upgrade a building to rank up.');
  const core = pending.reduce((s, r) => s + rankRewardCore(r), 0);
  const pulse = pending.reduce((s, r) => s + rankRewardPulse(r), 0);
  const paid = await payMilestones(c, pending.map((r) => `rank:${r}`), core, pulse, row, live);
  return c.json({ ok: true, ranks: pending, ...paid });
});

/** POST /api/mods { building, level, choice }: pick a node mod for a level you have reached. Permanent. */
missions.post('/mods', async (c) => {
  const body = await readJson(c);
  const { building, level, choice } = body;
  if (typeof building !== 'string' || !isModBuilding(building)) throw new ApiError(400, 'bad_building', 'That building has no mods.');
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 2) throw new ApiError(400, 'bad_level', 'Pick a level from 2 up.');
  if (choice !== 0 && choice !== 1) throw new ApiError(400, 'bad_choice', 'Pick one of the two mods.');
  const { live } = await loadLive(c);
  if (levelOf(live, building) < level) throw new ApiError(400, 'not_reached', 'Upgrade the building to that level first.');
  try {
    await c.env.DB.prepare('INSERT INTO mods (player_id, building, level, choice, at) VALUES (?, ?, ?, ?, ?)')
      .bind(live.id, building, level, choice, c.var.now)
      .run();
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(400, 'picked', 'You already picked a mod for that level.');
    throw err;
  }
  const mod = MODS[building][choice];
  return c.json({ ok: true, building, level, choice, mod: { id: mod.id, name: mod.name, text: mod.text } });
});
