// Wanted: among the given nodes, the one with the most raid wins since the start of the week.
import { WANTED_MIN_WINS } from '../game';

export async function findWanted(db: D1Database, ids: readonly string[], weekStart: number): Promise<{ id: string; wins: number } | null> {
  if (ids.length === 0) return null;
  const marks = ids.map(() => '?').join(', ');
  const top = await db
    .prepare(
      `SELECT attacker_id AS id, COUNT(*) AS wins FROM raids
       WHERE winner = 'attacker' AND created_at >= ? AND attacker_id IN (${marks})
       GROUP BY attacker_id ORDER BY wins DESC, MIN(created_at) ASC LIMIT 1`,
    )
    .bind(weekStart, ...ids)
    .first<{ id: string; wins: number }>();
  return top && top.wins >= WANTED_MIN_WINS ? top : null;
}
