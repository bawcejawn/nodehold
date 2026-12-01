// Daily mission counters and the training drill flag (v2 Phase 1).
import {
  COUNTERS,
  type Counter,
  type DailyCounters,
  MISSIONS_PER_DAY,
  bonusRewardCore,
  cacheTiles,
  BONUS_REWARD_PULSE,
  MISSION_REWARD_PULSE,
  emptyCounters,
  missionRewardCore,
  missionStatus,
  periodDay,
  type ModBonuses,
  type ModPick,
  isModBuilding,
  modBonuses,
} from '../game';

export interface DailyRow {
  counters: DailyCounters;
  claimedMask: number;
}

type DbRow = Record<Counter, number> & { claimed_mask: number };

export async function loadDaily(db: D1Database, playerId: string, periodId: string): Promise<DailyRow> {
  const row = await db
    .prepare('SELECT * FROM daily_progress WHERE player_id = ? AND period_id = ?')
    .bind(playerId, periodId)
    .first<DbRow>();
  if (!row) return { counters: emptyCounters(), claimedMask: 0 };
  const counters = emptyCounters();
  for (const k of COUNTERS) counters[k] = row[k] ?? 0;
  return { counters, claimedMask: row.claimed_mask };
}

/** Upsert that adds to today's counters. Only counters with a positive delta are touched. */
export function bumpStatement(db: D1Database, playerId: string, periodId: string, delta: Partial<DailyCounters>): D1PreparedStatement | null {
  const keys = COUNTERS.filter((k) => (delta[k] ?? 0) > 0);
  if (keys.length === 0) return null;
  const cols = keys.join(', ');
  const marks = keys.map(() => '?').join(', ');
  const sets = keys.map((k) => `${k} = ${k} + excluded.${k}`).join(', ');
  return db
    .prepare(
      `INSERT INTO daily_progress (player_id, period_id, ${cols}) VALUES (?, ?, ${marks})
       ON CONFLICT(player_id, period_id) DO UPDATE SET ${sets}`,
    )
    .bind(playerId, periodId, ...keys.map((k) => delta[k] as number));
}

export async function loadDrillDone(db: D1Database, playerId: string): Promise<boolean> {
  const row = await db.prepare('SELECT drill_won_at FROM tutorial WHERE player_id = ?').bind(playerId).first<{ drill_won_at: number }>();
  return (row?.drill_won_at ?? 0) > 0;
}

export function dailyView(periodId: string, daily: DailyRow, nodeCoreLevel: number) {
  const list = missionStatus(periodDay(periodId), daily.counters, daily.claimedMask);
  const bonusClaimed = (daily.claimedMask & (1 << MISSIONS_PER_DAY)) !== 0;
  return {
    missions: list.map((m) => ({
      index: m.index,
      id: m.id,
      title: m.title,
      goal: m.goal,
      progress: m.progress,
      done: m.done,
      claimed: m.claimed,
      rewardCore: missionRewardCore(nodeCoreLevel),
      rewardPulse: MISSION_REWARD_PULSE,
    })),
    bonus: {
      index: MISSIONS_PER_DAY,
      ready: list.every((m) => m.claimed) && !bonusClaimed,
      claimed: bonusClaimed,
      rewardCore: bonusRewardCore(nodeCoreLevel),
      rewardPulse: BONUS_REWARD_PULSE,
    },
    counters: daily.counters,
  };
}

export type DailyView = ReturnType<typeof dailyView>;

/** Today's signal caches this player has not picked up yet. */
export async function remainingCaches(db: D1Database, p: { id: string; x: number; y: number }, periodId: string, blocked: ReadonlySet<string>) {
  const tiles = cacheTiles(p.id, periodDay(periodId), { x: p.x, y: p.y }, blocked);
  const got = await db
    .prepare('SELECT x, y FROM cache_pickups WHERE player_id = ? AND period_id = ?')
    .bind(p.id, periodId)
    .all<{ x: number; y: number }>();
  const taken = new Set(got.results.map((g) => `${g.x},${g.y}`));
  return tiles.filter((t) => !taken.has(`${t.x},${t.y}`));
}

export async function loadOverclockAt(db: D1Database, playerId: string): Promise<number> {
  const row = await db.prepare('SELECT overclock_at FROM timers WHERE player_id = ?').bind(playerId).first<{ overclock_at: number }>();
  return row?.overclock_at ?? 0;
}

export async function loadMilestones(db: D1Database, playerId: string): Promise<Set<string>> {
  const res = await db.prepare('SELECT key FROM milestones WHERE player_id = ?').bind(playerId).all<{ key: string }>();
  return new Set(res.results.map((r) => r.key));
}

export async function loadMods(db: D1Database, playerId: string): Promise<ModPick[]> {
  const res = await db
    .prepare('SELECT building, level, choice FROM mods WHERE player_id = ?')
    .bind(playerId)
    .all<{ building: string; level: number; choice: number }>();
  return res.results
    .filter((r) => isModBuilding(r.building) && (r.choice === 0 || r.choice === 1))
    .map((r) => ({ building: r.building as ModPick['building'], level: r.level, choice: r.choice as 0 | 1 }));
}

/** Mod bonuses for several players at once (for map intel). */
export async function loadModBonusesFor(db: D1Database, ids: string[]): Promise<Map<string, ModBonuses>> {
  const out = new Map<string, ModBonuses>();
  if (ids.length === 0) return out;
  const marks = ids.map(() => '?').join(', ');
  const res = await db
    .prepare(`SELECT player_id, building, level, choice FROM mods WHERE player_id IN (${marks})`)
    .bind(...ids)
    .all<{ player_id: string; building: string; level: number; choice: number }>();
  const by = new Map<string, ModPick[]>();
  for (const r of res.results) {
    if (!isModBuilding(r.building) || (r.choice !== 0 && r.choice !== 1)) continue;
    const list = by.get(r.player_id) ?? [];
    list.push({ building: r.building, level: r.level, choice: r.choice });
    by.set(r.player_id, list);
  }
  for (const [id, picks] of by) out.set(id, modBonuses(picks));
  return out;
}
