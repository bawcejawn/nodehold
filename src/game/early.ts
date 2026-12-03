// Early-game safety net (v2): nobody should end up broke with nothing to do.

/** For the first 3 days, a lost raid on a computer outpost gives the attempt back. */
export const ROOKIE_MS = 3 * 86_400_000;

export function isRookie(createdAt: number, now: number): boolean {
  return now - createdAt < ROOKIE_MS;
}

/** A win on a computer outpost always pays at least this much Core. */
export function outpostLootFloor(raidCampLevel: number, destructionPct = 100): number {
  // Raids are the best Core in the game: a 3-star outpost raid pays more than a mission or a shard.
  return Math.floor((250 * raidCampLevel * destructionPct) / 100);
}

/** Outposts recover faster than players, so there is always a target. */
export const OUTPOST_SHIELD_MS = 4 * 3_600_000;

/** Overclock: collect one hour of Generator output right away, every 3 hours. */
export const OVERCLOCK_COOLDOWN_MS = 3 * 3_600_000;
