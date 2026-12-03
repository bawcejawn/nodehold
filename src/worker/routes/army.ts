// The army: train troops with Core in the Raid Camp. They are spent when you attack.
import { Hono } from 'hono';
import {
  MAX_QUEUE,
  TRAIN_SECONDS,
  TROOP_KINDS,
  TROOP_SPACE,
  TROOP_INFO,
  TROOP_UNLOCK,
  type TroopKind,
  type ArmyState,
  campCapacity,
  enqueue,
  spaceUsed,
  trainCost,
} from '../../game';
import { ApiError, loadLive, readJson } from '../common';
import type { AppEnv } from '../env';
import { StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';
import { loadArmy, saveArmyStatement } from '../army';

export const army = new Hono<AppEnv>();

function armyView(a: ArmyState, campLevel: number, nodeCore: number) {
  return {
    troops: a.troops,
    queue: a.queue,
    capacity: campCapacity(campLevel),
    used: spaceUsed(a),
    kinds: Object.fromEntries(
      TROOP_KINDS.map((k) => [
        k,
        { space: TROOP_SPACE[k], seconds: TRAIN_SECONDS[k], core: trainCost(k, campLevel), unlockAt: TROOP_UNLOCK[k], open: nodeCore >= TROOP_UNLOCK[k] },
      ]),
    ) as Record<TroopKind, { space: number; seconds: number; core: number; unlockAt: number; open: boolean }>,
  };
}

/** GET /api/army: your troops, what is training, camp space and costs. Never writes. */
army.get('/army', async (c) => {
  const { live } = await loadLive(c);
  return c.json(armyView(await loadArmy(c.env.DB, live.id, c.var.now), live.raid_camp_lvl, live.node_core_lvl));
});

/** POST /api/army/train { kind, n }: pay Core now, troops join one after another. */
army.post('/army/train', async (c) => {
  const body = await readJson(c);
  const kind = body.kind;
  const n = Number(body.n ?? 1);
  if (typeof kind !== 'string' || !(TROOP_KINDS as readonly string[]).includes(kind)) throw new ApiError(400, 'bad_troop', 'Pick a troop to train.');
  if (!Number.isInteger(n) || n < 1 || n > 40) throw new ApiError(400, 'bad_count', 'Train 1 to 40 at a time.');
  const k = kind as TroopKind;
  const db = c.env.DB;
  const now = c.var.now;
  const { row, live } = await loadLive(c, true);
  const a = await loadArmy(db, live.id, now);
  if (live.node_core_lvl < TROOP_UNLOCK[k]) throw new ApiError(400, 'locked', `${TROOP_INFO[k].name} unlock at Node Core ${TROOP_UNLOCK[k]}.`);
  const cap = campCapacity(live.raid_camp_lvl);
  if (spaceUsed(a) + TROOP_SPACE[k] * n > cap) throw new ApiError(400, 'camp_full', 'Your Raid Camp is full. Attack to make room, or upgrade the Raid Camp.');
  if (a.queue.length + n > MAX_QUEUE) throw new ApiError(400, 'queue_full', 'The training line is full.');
  const cost = trainCost(k, live.raid_camp_lvl) * n;
  if (live.core < cost) throw new ApiError(400, 'need_core', `You need ${cost - live.core} more Core.`);
  const after = enqueue(a, k, n, now);
  try {
    await runGuardedBatch(db, [updatePlayerStatement(db, row, { ...live, core: live.core - cost }), guardStatement(db), saveArmyStatement(db, live.id, after, now)]);
  } catch (err) {
    if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'Something changed. Please try again.');
    throw err;
  }
  return c.json({ ok: true, cost, ...armyView(after, live.raid_camp_lvl, live.node_core_lvl), revision: row.revision + 1 });
});
