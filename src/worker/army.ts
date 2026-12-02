// Load and save the army (trained troops and the training line).
import { type ArmyState, parseArmy, settleArmy } from '../game';

export async function loadArmy(db: D1Database, playerId: string, now: number): Promise<ArmyState> {
  const row = await db
    .prepare('SELECT strike, siege, swarm, queue FROM army WHERE player_id = ?')
    .bind(playerId)
    .first<{ strike: number; siege: number; swarm: number; queue: string }>();
  return settleArmy(parseArmy(row ?? null), now);
}

export function saveArmyStatement(db: D1Database, playerId: string, a: ArmyState, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO army (player_id, strike, siege, swarm, queue, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET strike = excluded.strike, siege = excluded.siege, swarm = excluded.swarm,
         queue = excluded.queue, updated_at = excluded.updated_at`,
    )
    .bind(playerId, a.troops.strike, a.troops.siege, a.troops.swarm, JSON.stringify(a.queue), now);
}
