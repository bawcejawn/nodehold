import { Hono } from 'hono';
import {
  STREAK_SHIELD_MS,
  UPGRADE_RATE_LIMIT_MS,
  checkLayout,
  parseLayout,
  type Layout,
  crewTest,
  checkUpgrade,
  fitIntoVault,
  isBuildingType,
  layoutBonus,
  milestoneAt,
  milestoneKey,
  vaultCapacity,
  FORK_SHIELD_MS,
  FORK_START_CORE,
  FORK_UNLOCK_NODE_CORE,
  MAX_FORKS,
  canFork,
  forkBadge,
  buildSeconds,
  builderCount,
} from '../../game';
import { loadBuilds } from '../builds';
import { loadArmy } from '../army';
import { starsToday } from './goals';
import { ApiError, activeShieldEndsAt, checkRevision, loadLive, loadScout, readJson, resetInfo, scoutMovesLeft, unlockStatements } from '../common';
import type { AppEnv } from '../env';
import { guardStatement, raidsLeft, runGuardedBatch, updatePlayerStatement } from '../player';
import { buildingsView, levelOf, meView, type MeExtras } from '../view';
import { loadLayout, loadPower, loadUnits } from '../power';
import { crewSetup } from '../crews';
import { bumpStatement, loadDaily, loadDrillDone, loadMilestones, loadMods, loadOverclockAt } from '../daily';
import type { PlayerRow } from '../player';

export const base = new Hono<AppEnv>();

async function unreadCount(db: D1Database, playerId: string): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE player_id = ? AND unread = 1').bind(playerId).first<{ n: number }>();
  return r?.n ?? 0;
}

async function extrasFor(db: D1Database, p: PlayerRow, now: number): Promise<MeExtras> {
  const [daily, drillDone, overclockAt] = await Promise.all([
    loadDaily(db, p.id, resetInfo(now).periodId),
    loadDrillDone(db, p.id),
    loadOverclockAt(db, p.id),
  ]);
  const [milestones, mods, units, layout, builds, stars, army] = await Promise.all([
    loadMilestones(db, p.id),
    loadMods(db, p.id),
    loadUnits(db, p.id),
    loadLayout(db, p.id, p.walls_lvl, p.turrets_lvl, p.node_core_lvl),
    loadBuilds(db, p.id),
    starsToday(db, p),
    loadArmy(db, p.id, now),
  ]);
  return { daily, drillDone, overclockAt, milestones, mods, units, layout, builds, stars, army };
}

/** GET /api/me: computed on read, never writes. */
base.get('/me', async (c) => {
  const { live, boost } = await loadLive(c);
  const scout = await loadScout(c.env.DB, live, c.var.now);
  const [unread, extras] = await Promise.all([unreadCount(c.env.DB, live.id), extrasFor(c.env.DB, live, c.var.now)]);
  return c.json(meView(live, boost, scout, c.env, c.var.now, unread, extras));
});

/** GET /api/me/daily-hook: the payload a future Knode Daily Card can show. Never writes. */
base.get('/me/daily-hook', async (c) => {
  const { row, live } = await loadLive(c);
  const scout = await loadScout(c.env.DB, live, c.var.now);
  const shield = activeShieldEndsAt(live, c.var.now);
  return c.json({
    coreWaiting: Math.max(0, live.core - row.core),
    raidsLeft: raidsLeft(live),
    scoutMovesLeft: scoutMovesLeft(scout),
    streak: live.streak,
    shieldEndsAt: shield === null ? null : new Date(shield).toISOString(),
    resetAt: new Date(resetInfo(c.var.now).resetAt).toISOString(),
  });
});

/** GET /api/base: buildings, costs and gates. Never writes. */
base.get('/base', async (c) => {
  const { live, boost } = await loadLive(c);
  const scout = await loadScout(c.env.DB, live, c.var.now);
  const [unread, extras] = await Promise.all([unreadCount(c.env.DB, live.id), extrasFor(c.env.DB, live, c.var.now)]);
  return c.json({
    ...meView(live, boost, scout, c.env, c.var.now, unread, extras),
    buildings: buildingsView(live, extras.builds),
  });
});

/** POST /api/base/collect: save accrued Core and Pulse, and count today's visit for the streak. */
base.post('/base/collect', async (c) => {
  const body = await readJson(c);
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  await runGuardedBatch(c.env.DB, [
    updatePlayerStatement(c.env.DB, row, live),
    guardStatement(c.env.DB),
    ...unlockStatements(c.env.DB, live, c.var.now),
  ]);
  return c.json({ ok: true, core: live.core, pulse: live.pulse, streak: live.streak, revision: row.revision + 1 });
});

/** POST /api/buildings/:type/upgrade with { revision }. */
base.post('/buildings/:type/upgrade', async (c) => {
  const type = c.req.param('type');
  if (!isBuildingType(type)) throw new ApiError(404, 'unknown_building', 'There is no building with that name.');
  const body = await readJson(c);
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, true);
  if (c.var.now - row.last_upgrade_at < UPGRADE_RATE_LIMIT_MS) {
    throw new ApiError(429, 'slow_down', 'One upgrade a second, please.');
  }
  const level = levelOf(live, type);
  const builds = await loadBuilds(c.env.DB, live.id);
  if (builds.some((b) => b.type === type)) throw new ApiError(400, 'building', 'This building is already being upgraded.');
  if (builds.length >= builderCount(live.node_core_lvl)) {
    throw new ApiError(400, 'no_builder', 'All your builders are busy. Wait for one to finish.');
  }
  const check = checkUpgrade(type, level, live.node_core_lvl, live.core);
  if (!check.ok) {
    const messages = {
      max_level: 'This building is already at the top level.',
      node_core_gate: 'Upgrade Node Core first.',
      not_enough_core: `You need ${check.cost?.toLocaleString('en-US')} Core for this upgrade.`,
    } as const;
    throw new ApiError(400, check.reason, messages[check.reason], { cost: check.cost ?? null });
  }
  const after = { ...live, core: live.core - check.cost, last_upgrade_at: c.var.now };
  const secs = buildSeconds(check.nextLevel);
  const doneAt = secs > 0 ? c.var.now + secs * 1000 : null;
  if (doneAt === null) after[`${type}_lvl` as const] = check.nextLevel;
  // Building milestone: a one-time bonus at levels 4 and 8.
  // Paid once per building and level, even after a Hard Fork takes you back to level 1.
  const reached = milestoneAt(check.nextLevel);
  const paidBefore = reached
    ? await c.env.DB.prepare('SELECT 1 AS x FROM milestones WHERE player_id = ? AND key = ?').bind(live.id, milestoneKey(type, check.nextLevel)).first()
    : null;
  const milestone = reached && !paidBefore ? reached : null;
  const vaultAfter = type === 'vault' && doneAt === null ? check.nextLevel : live.vault_lvl;
  if (milestone) {
    after.core = fitIntoVault(after.core, milestone.core, vaultCapacity(vaultAfter));
    after.pulse += milestone.pulse;
    after.season_pulse += milestone.pulse;
  }
  const bump = bumpStatement(c.env.DB, live.id, live.period_id, { upgrades: 1 });
  await runGuardedBatch(c.env.DB, [
    updatePlayerStatement(c.env.DB, row, after),
    guardStatement(c.env.DB),
    ...unlockStatements(c.env.DB, after, c.var.now),
    ...(bump ? [bump] : []),
    ...(doneAt !== null
      ? [c.env.DB.prepare('INSERT INTO builds (player_id, type, level, done_at) VALUES (?, ?, ?, ?)').bind(live.id, type, check.nextLevel, doneAt)]
      : []),
    ...(milestone
      ? [c.env.DB.prepare('INSERT OR IGNORE INTO milestones (player_id, key, at) VALUES (?, ?, ?)').bind(live.id, milestoneKey(type, check.nextLevel), c.var.now)]
      : []),
  ]);
  return c.json({
    ok: true,
    type,
    level: doneAt === null ? check.nextLevel : level,
    to: check.nextLevel,
    doneAt,
    cost: check.cost,
    core: after.core,
    milestone: milestone ? { core: milestone.core, coreKept: after.core - (live.core - check.cost), pulse: milestone.pulse } : null,
    revision: row.revision + 1,
  });
});

/** POST /api/shields/streak: spend a streak-shield token for an 8-hour shield. */
base.post('/shields/streak', async (c) => {
  const body = await readJson(c);
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  if (live.streak_shield_tokens < 1) throw new ApiError(400, 'no_token', 'You have no streak shield saved. Keep a 7-day streak to earn one.');
  if (live.shield_ends_at > c.var.now || live.newbie_shield_ends_at > c.var.now) {
    throw new ApiError(400, 'already_shielded', 'Your node is already shielded.');
  }
  const after = { ...live, streak_shield_tokens: live.streak_shield_tokens - 1, shield_ends_at: c.var.now + STREAK_SHIELD_MS };
  await runGuardedBatch(c.env.DB, [updatePlayerStatement(c.env.DB, row, after), guardStatement(c.env.DB)]);
  return c.json({ ok: true, shieldEndsAt: after.shield_ends_at, revision: row.revision + 1 });
});

/** Read a layout from a request and check it against the player's levels. Unplaced Arc Towers and mines are placed for them. */
function readLayout(body: Record<string, unknown>, live: { walls_lvl: number; turrets_lvl: number; node_core_lvl: number }): Layout {
  const cells = (v: unknown) =>
    Array.isArray(v) && v.length <= 64 ? v.map((x) => ({ x: Number((x as { x: unknown })?.x), y: Number((x as { y: unknown })?.y) })) : null;
  const walls = cells(body.walls);
  const turrets = cells(body.turrets);
  const towers = body.towers === undefined ? [] : cells(body.towers);
  const mines = body.mines === undefined ? [] : cells(body.mines);
  if (!walls || !turrets || !towers || !mines) throw new ApiError(400, 'bad_layout', 'That layout could not be read.');
  const raw = { walls, turrets, towers, mines };
  const problem = checkLayout(raw, live.walls_lvl, live.turrets_lvl, live.node_core_lvl);
  if (problem) throw new ApiError(400, 'bad_layout', problem);
  return parseLayout(JSON.stringify(raw), live.walls_lvl, live.turrets_lvl, live.node_core_lvl);
}

/** POST /api/layout { walls, turrets, towers?, mines? }: save where your defenses stand. */
base.post('/layout', async (c) => {
  const body = await readJson(c);
  const { live } = await loadLive(c);
  const layout = readLayout(body, live);
  await c.env.DB.prepare(
    'INSERT INTO layouts (player_id, data, at) VALUES (?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET data = excluded.data, at = excluded.at',
  )
    .bind(live.id, JSON.stringify(layout), c.var.now)
    .run();
  return c.json({ ok: true, bonus: layoutBonus(layout) });
});

/**
 * POST /api/layout/test { walls, turrets }: a rival crew tries every side of this layout (saved or not).
 * Returns how each side went and the battle on your weakest side to watch. Never writes.
 */
base.post('/layout/test', async (c) => {
  const body = await readJson(c);
  const { live } = await loadLive(c);
  const layout = readLayout(body, live);
  const power = await loadPower(c.env.DB, live.id);
  const setup = crewSetup(live, layout, power.defensePct, 0);
  const test = crewTest(setup);
  return c.json({ sides: test.sides, worst: test.worst, battle: { setup, drops: test.drops } });
});

/**
 * POST /api/fork { revision }: Hard Fork. Restart every building at level 1 with a little Core and a
 * 24-hour shield, for a permanent bonus (+5% Core income, +2% attack per fork, up to 5).
 * Keeps units, Node Index, titles, base looks and Pulse. Rewards already collected do not pay twice.
 */
base.post('/fork', async (c) => {
  const body = await readJson(c);
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, true);
  if (!canFork(live.node_core_lvl, live.forks ?? 0)) {
    throw new ApiError(400, 'cannot_fork', live.forks >= MAX_FORKS ? 'You have forked the most times already.' : `Reach Node Core level ${FORK_UNLOCK_NODE_CORE} to Hard Fork.`);
  }
  const now = c.var.now;
  const after: PlayerRow = {
    ...live,
    forks: (live.forks ?? 0) + 1,
    core: FORK_START_CORE,
    core_updated_at: now,
    node_core_lvl: 1,
    generator_lvl: 1,
    vault_lvl: 1,
    walls_lvl: 1,
    turrets_lvl: 1,
    raid_camp_lvl: 1,
    pulse_beacon_lvl: 1,
    shield_ends_at: Math.max(live.shield_ends_at, now + FORK_SHIELD_MS),
  };
  await runGuardedBatch(c.env.DB, [
    updatePlayerStatement(c.env.DB, row, after),
    guardStatement(c.env.DB),
    c.env.DB.prepare('DELETE FROM layouts WHERE player_id = ?').bind(live.id),
    c.env.DB.prepare('DELETE FROM builds WHERE player_id = ?').bind(live.id),
  ]);
  return c.json({ ok: true, forks: after.forks, badge: forkBadge(after.forks), revision: row.revision + 1 });
});
