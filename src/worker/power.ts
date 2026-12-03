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
  type Layout,
  type Stance,
  layoutBonus,
  parseLayout,
  forkAttackPct,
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
  const [mods, units, fork] = await Promise.all([
    loadMods(db, playerId),
    loadUnits(db, playerId),
    db.prepare('SELECT forks FROM players WHERE id = ?').bind(playerId).first<{ forks: number }>(),
  ]);
  return combinePower(modBonuses(mods), units, forkAttackPct(fork?.forks ?? 0));
}

export async function loadLayout(db: D1Database, playerId: string, wallsLevel: number, turretsLevel: number, nodeCore = 1): Promise<Layout> {
  const row = await db.prepare('SELECT data FROM layouts WHERE player_id = ?').bind(playerId).first<{ data: string }>();
  return parseLayout(row?.data ?? null, wallsLevel, turretsLevel, nodeCore);
}

const NO_LAYOUT: Record<Stance, number> = { strike: 0, siege: 0, swarm: 0 };

/** Layout defense per stance. Computer outposts do not get one. */
export async function loadLayoutPct(
  db: D1Database,
  p: { id: string; walls: number; turrets: number; isBot: boolean },
): Promise<Record<Stance, number>> {
  if (p.isBot) return NO_LAYOUT;
  return layoutBonus(await loadLayout(db, p.id, p.walls, p.turrets));
}

/** Defense bonuses for several players (map intel): mods and squad, plus layout by stance. */
export async function loadDefenseFor(
  db: D1Database,
  list: { id: string; walls: number; turrets: number; isBot: boolean }[],
): Promise<Map<string, { pct: number; layout: Record<Stance, number> }>> {
  const out = new Map<string, { pct: number; layout: Record<Stance, number> }>();
  await Promise.all(
    list.map(async (p) => {
      const [power, layout] = await Promise.all([loadPower(db, p.id), loadLayoutPct(db, p)]);
      out.set(p.id, { pct: power.defensePct, layout });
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
