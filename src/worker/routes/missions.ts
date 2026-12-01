import { Hono } from 'hono';
import {
  DRILL_REWARD_CORE,
  OVERCLOCK_COOLDOWN_MS,
  checkClaim,
  fitIntoVault,
  generatorCorePerHour,
  isStance,
  periodDay,
  resolveDrill,
  vaultCapacity,
} from '../../game';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import { loadDaily, loadDrillDone, loadOverclockAt } from '../daily';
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
  const outcome = resolveDrill(live.raid_camp_lvl, body.stance);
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
  const core = generatorCorePerHour(live.generator_lvl);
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
