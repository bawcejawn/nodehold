// Load and save the army (trained troops and the training line).
import { type ArmyState, parseArmy, settleArmy } from '../game';

export async function loadArmy(db: D1Database, playerId: string, now: number): Promise<ArmyState> {
  const row = await db
    .prepare('SELECT strike, siege, swarm, arcer, mender, queue FROM army WHERE player_id = ?')
    .bind(playerId)
    .first<{ strike: number; siege: number; swarm: number; arcer: number; mender: number; queue: string }>();
  return settleArmy(parseArmy(row ?? null), now);
}

export function saveArmyStatement(db: D1Database, playerId: string, a: ArmyState, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO army (player_id, strike, siege, swarm, arcer, mender, queue, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET strike = excluded.strike, siege = excluded.siege, swarm = excluded.swarm,
         arcer = excluded.arcer, mender = excluded.mender,
         queue = excluded.queue, updated_at = excluded.updated_at`,
    )
    .bind(playerId, a.troops.strike, a.troops.siege, a.troops.swarm, a.troops.arcer, a.troops.mender, JSON.stringify(a.queue), now);
}
