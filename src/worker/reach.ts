// Explore anti-cheat: the client walks the scout, so the server checks each pickup was reachable in time
// from the last place it saw you. Generous on purpose: it stops teleports and grab-everything scripts,
// not honest players on a slow network.
import { type Point, minWalkMs } from '../game';
import { ApiError } from './common';

export async function checkReach(db: D1Database, playerId: string, to: Point, now: number): Promise<D1PreparedStatement> {
  const last = await db.prepare('SELECT x, y, at FROM world_pos WHERE player_id = ?').bind(playerId).first<{ x: number; y: number; at: number }>();
  if (last && now - last.at < minWalkMs(last, to)) {
    throw new ApiError(400, 'too_fast', 'Your scout cannot be there yet. Walk there first.');
  }
  return seenAt(db, playerId, to, now);
}

export function seenAt(db: D1Database, playerId: string, at: Point, now: number): D1PreparedStatement {
  return db
    .prepare('INSERT INTO world_pos (player_id, x, y, at) VALUES (?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET x = excluded.x, y = excluded.y, at = excluded.at')
    .bind(playerId, at.x, at.y, now);
}
