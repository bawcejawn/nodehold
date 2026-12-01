// A player's combined power: node mods plus equipped units.
import {
  type OwnedUnit,
  type Power,
  type UnitKind,
  UNITS,
  combinePower,
  hasFreeSlot,
  isUnitKind,
  modBonuses,
} from '../game';
import { loadMods } from './daily';

export async function loadUnits(db: D1Database, playerId: string): Promise<OwnedUnit[]> {
  const res = await db
    .prepare('SELECT kind, level, copies, equipped FROM units WHERE player_id = ?')
    .bind(playerId)
    .all<{ kind: string; level: number; copies: number; equipped: number }>();
  return res.results
    .filter((r) => isUnitKind(r.kind))
    .map((r) => ({ kind: r.kind as UnitKind, level: r.level, copies: r.copies, equipped: r.equipped === 1 }));
}

export async function loadPower(db: D1Database, playerId: string): Promise<Power> {
  const [mods, units] = await Promise.all([loadMods(db, playerId), loadUnits(db, playerId)]);
  return combinePower(modBonuses(mods), units);
}

/** Defense bonus for several players (map intel). */
export async function loadDefenseFor(db: D1Database, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await Promise.all(
    [...new Set(ids)].map(async (id) => {
      out.set(id, (await loadPower(db, id)).defensePct);
    }),
  );
  return out;
}

/**
 * The statement that adds one unit: a new unit joins at level 1 (equipped when a
 * slot is free); a unit you already have gains a copy for leveling up.
 */
export function grantUnitStatement(db: D1Database, playerId: string, kind: UnitKind, owned: readonly OwnedUnit[]): D1PreparedStatement {
  const equip = hasFreeSlot(owned, UNITS[kind].role) ? 1 : 0;
  return db
    .prepare(
      `INSERT INTO units (player_id, kind, level, copies, equipped) VALUES (?, ?, 1, 0, ?)
       ON CONFLICT(player_id, kind) DO UPDATE SET copies = copies + 1`,
    )
    .bind(playerId, kind, equip);
}
