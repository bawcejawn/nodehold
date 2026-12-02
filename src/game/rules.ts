// Shields, anti-bullying, periods, streaks, map range and producer boost.

export const NEWBIE_SHIELD_MS = 24 * 3_600_000;
export const RAID_SHIELD_MS = 8 * 3_600_000;
export const STREAK_SHIELD_MS = 8 * 3_600_000;
export const INTEL_MS = 6 * 3_600_000;
export const REVENGE_WINDOW_MS = 24 * 3_600_000;
export const RAIDS_PER_PERIOD = 3;
export const SCOUT_MOVES_PER_PERIOD = 8;
export const SECTOR_SIZE = 32;
export const ANTI_BULLY_GAP = 3;
export const RAID_RATE_LIMIT_MS = 2000;
export const UPGRADE_RATE_LIMIT_MS = 1000;
export const DAY_MS = 86_400_000;

// ---------- shields ----------

export function hasNewbieShield(newbieShieldEndsAt: number, now: number): boolean {
  return newbieShieldEndsAt > now;
}

export function hasRaidShield(shieldEndsAt: number, now: number): boolean {
  return shieldEndsAt > now;
}

export function isShielded(p: { newbieShieldEndsAt: number; shieldEndsAt: number }, now: number): boolean {
  return hasNewbieShield(p.newbieShieldEndsAt, now) || hasRaidShield(p.shieldEndsAt, now);
}

/** Sending a raid ends a normal shield. A newbie shield is never broken by attacking. */
export function shieldAfterAttacking(shieldEndsAt: number, now: number): number {
  return hasRaidShield(shieldEndsAt, now) ? now : shieldEndsAt;
}

/** True when the target's Node Core is more than 3 levels below the attacker's. */
export function isBullying(attackerNodeCore: number, defenderNodeCore: number): boolean {
  return defenderNodeCore < attackerNodeCore - ANTI_BULLY_GAP;
}

// ---------- periods (reset at 00:00 UTC) ----------

export function dayNumber(now: number): number {
  return Math.floor(now / DAY_MS);
}

/** Period id is the UTC date of the window, for example "2026-12-02". */
export function periodId(now: number): string {
  return new Date(dayNumber(now) * DAY_MS).toISOString().slice(0, 10);
}

export function periodDay(id: string): number {
  return dayNumber(Date.parse(`${id}T00:00:00Z`));
}

export function periodStart(now: number): number {
  return dayNumber(now) * DAY_MS;
}

export function nextResetAt(now: number): number {
  return periodStart(now) + DAY_MS;
}

/** Monday-start week number (1 Jan 1970 was a Thursday). */
export function weekId(day: number): number {
  return Math.floor((day + 3) / 7);
}

// ---------- streak ----------

export interface StreakState {
  streak: number;
  lastSeenPeriodId: string | null;
  skipsUsedWeek: number;
  weekId: number;
  shieldTokens: number;
}

/**
 * Count today's visit. One missed day per week is forgiven. Every 7th streak day
 * grants one streak-shield token (max 1 stored).
 */
export function advanceStreak(state: StreakState, now: number): { state: StreakState; counted: boolean } {
  const today = dayNumber(now);
  const currentWeek = weekId(today);
  const skipsUsed = state.weekId === currentWeek ? state.skipsUsedWeek : 0;
  const base = { ...state, skipsUsedWeek: skipsUsed, weekId: currentWeek };

  if (state.lastSeenPeriodId === null) {
    return { state: { ...base, streak: 1, lastSeenPeriodId: periodId(now) }, counted: true };
  }
  const gap = today - periodDay(state.lastSeenPeriodId);
  if (gap <= 0) return { state: base, counted: false };

  let streak: number;
  let skips = skipsUsed;
  if (gap === 1) streak = state.streak + 1;
  else if (gap === 2 && skips < 1) {
    streak = state.streak + 1;
    skips += 1;
  } else streak = 1;

  const shieldTokens = streak % 7 === 0 ? Math.min(1, state.shieldTokens + 1) : state.shieldTokens;
  return {
    state: { streak, lastSeenPeriodId: periodId(now), skipsUsedWeek: skips, weekId: currentWeek, shieldTokens },
    counted: true,
  };
}

// ---------- map ----------

export function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export type Direction = 'n' | 's' | 'e' | 'w';

export function isDirection(value: unknown): value is Direction {
  return value === 'n' || value === 's' || value === 'e' || value === 'w';
}

/** Move one tile; returns null if the move would leave the 32x32 sector. */
export function step(x: number, y: number, dir: Direction): { x: number; y: number } | null {
  const nx = x + (dir === 'e' ? 1 : dir === 'w' ? -1 : 0);
  const ny = y + (dir === 's' ? 1 : dir === 'n' ? -1 : 0);
  if (nx < 0 || ny < 0 || nx >= SECTOR_SIZE || ny >= SECTOR_SIZE) return null;
  return { x: nx, y: ny };
}

/** Stockpile band shown instead of exact enemy Core. */
export function coreBand(core: number, capacity: number): 'light' | 'fair' | 'heavy' {
  if (core * 3 < capacity) return 'light';
  if (core * 3 < capacity * 2) return 'fair';
  return 'heavy';
}

// ---------- producer boost ----------

/** 100 + floor(400 * vhp / maxVhp), clipped to 100..500. 0 when nothing is adopted. */
export function producerBoostBp(producerVhp: number | null, maxVhp: number): number {
  if (producerVhp === null) return 0;
  const max = BigInt(Math.max(1, Math.floor(maxVhp)));
  const vhp = BigInt(Math.max(0, Math.floor(producerVhp)));
  const bp = 100 + Number((400n * vhp) / max);
  return Math.max(100, Math.min(500, bp));
}
