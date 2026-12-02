// Finish upgrades whose timer has run out, and list the ones still building.
import { type Build, isBuildingType } from '../game';
import { unlockStatements } from './common';
import { type BoostInfo, type PlayerRow, StaleRevisionError, guardStatement, loadPlayer, materialize, runGuardedBatch, updatePlayerStatement } from './player';

export async function loadBuilds(db: D1Database, playerId: string): Promise<Build[]> {
  const res = await db
    .prepare('SELECT type, level, done_at FROM builds WHERE player_id = ? ORDER BY done_at')
    .bind(playerId)
    .all<{ type: string; level: number; done_at: number }>();
  return res.results.filter((r) => isBuildingType(r.type)).map((r) => ({ type: r.type as Build['type'], level: r.level, doneAt: r.done_at }));
}

/**
 * Apply every finished upgrade to the stored row. Core earned before an upgrade finished
 * is counted at the old rate, after it at the new one. Returns the fresh row.
 */
export async function finishBuilds(db: D1Database, row: PlayerRow, boost: BoostInfo, now: number, season: string): Promise<PlayerRow> {
  const done = (await loadBuilds(db, row.id)).filter((b) => b.doneAt <= now);
  if (!done.length) return row;
  let p = row;
  for (const b of done) {
    p = materialize(p, { now: Math.max(p.core_updated_at, b.doneAt), boost, seasonId: season });
    p = { ...p, [`${b.type}_lvl`]: Math.max(p[`${b.type}_lvl` as const], b.level) };
  }
  // Only Core and Pulse move here. The daily refill is left to the normal read at `now`.
  p = { ...p, period_id: row.period_id, raids_used: row.raids_used, scouts_used: row.scouts_used };
  try {
    await runGuardedBatch(db, [
      updatePlayerStatement(db, row, p),
      guardStatement(db),
      ...unlockStatements(db, p, now),
      ...done.map((b) => db.prepare('DELETE FROM builds WHERE player_id = ? AND type = ? AND done_at = ?').bind(row.id, b.type, b.doneAt)),
    ]);
  } catch (err) {
    if (!(err instanceof StaleRevisionError)) throw err;
  }
  return (await loadPlayer(db, row.id)) ?? row;
}
