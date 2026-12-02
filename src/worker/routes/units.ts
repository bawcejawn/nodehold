// Your units: level them up with copies and Core, and pick who is in your squad.
import { Hono } from 'hono';
import { SQUAD_SLOTS, UNITS, UNIT_FORM_LEVELS, isUnitKind, unitFormName, unitLevelCost } from '../../game';
import { ApiError, checkRevision, loadLive, readJson } from '../common';
import type { AppEnv } from '../env';
import { StaleRevisionError, guardStatement, runGuardedBatch, updatePlayerStatement } from '../player';
import { loadUnits } from '../power';

export const units = new Hono<AppEnv>();

/** POST /api/units/:kind/level { revision }: spend copies and Core for the next level. */
units.post('/units/:kind/level', async (c) => {
  const kind = c.req.param('kind');
  if (!isUnitKind(kind)) throw new ApiError(404, 'no_unit', 'There is no unit like that.');
  const body = await readJson(c);
  const db = c.env.DB;
  const { row, live } = await loadLive(c, true);
  checkRevision(body, row, false);
  const owned = (await loadUnits(db, live.id)).find((u) => u.kind === kind);
  if (!owned) throw new ApiError(400, 'not_owned', 'Find this unit in the Wastes first.');
  const cost = unitLevelCost(owned.level);
  if (!cost) throw new ApiError(400, 'max_level', 'This unit is at its top level.');
  if (owned.copies < cost.copies) throw new ApiError(400, 'need_copies', `Find ${cost.copies - owned.copies} more of this unit first.`);
  if (live.core < cost.core) throw new ApiError(400, 'need_core', `You need ${cost.core - live.core} more Core.`);
  const after = { ...live, core: live.core - cost.core };
  try {
    await runGuardedBatch(db, [
      db
        .prepare('UPDATE units SET level = level + 1, copies = copies - ? WHERE player_id = ? AND kind = ? AND level = ? AND copies >= ?')
        .bind(cost.copies, live.id, kind, owned.level, cost.copies),
      guardStatement(db),
      updatePlayerStatement(db, row, after),
      guardStatement(db),
    ]);
  } catch (err) {
    if (err instanceof StaleRevisionError) throw new ApiError(409, 'stale', 'That changed in another tab. Please try again.');
    throw err;
  }
  const level = owned.level + 1;
  const evolved = (UNIT_FORM_LEVELS as readonly number[]).includes(level) ? unitFormName(kind, level) : null;
  return c.json({ ok: true, kind, level, evolved, spentCore: cost.core, revision: row.revision + 1 });
});

/** POST /api/units/:kind/equip { equipped }: put a unit in or out of your squad (3 raiders, 3 defenders). */
units.post('/units/:kind/equip', async (c) => {
  const kind = c.req.param('kind');
  if (!isUnitKind(kind)) throw new ApiError(404, 'no_unit', 'There is no unit like that.');
  const body = await readJson(c);
  const equipped = body.equipped === true;
  const db = c.env.DB;
  const { live } = await loadLive(c);
  const list = await loadUnits(db, live.id);
  const owned = list.find((u) => u.kind === kind);
  if (!owned) throw new ApiError(400, 'not_owned', 'Find this unit in the Wastes first.');
  const role = UNITS[kind].role;
  if (equipped && !owned.equipped && list.filter((u) => u.equipped && UNITS[u.kind].role === role).length >= SQUAD_SLOTS) {
    throw new ApiError(400, 'squad_full', `Your squad already has ${SQUAD_SLOTS} ${role}s. Take one out first.`);
  }
  await db.prepare('UPDATE units SET equipped = ? WHERE player_id = ? AND kind = ?').bind(equipped ? 1 : 0, live.id, kind).run();
  return c.json({ ok: true, kind, equipped });
});
