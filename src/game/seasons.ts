// Seasons: free 4-week races on the Signal Rating. Titles and base looks only, never prizes.
// Season numbers count from the first season after launch work began (Season 1 = the one holding 2026-12-02).
import { DAY_MS, dayNumber, weekId } from './rules';

export const SEASON_WEEKS = 4;
const WEEK_MS = 7 * DAY_MS;

/** Internal season index for a time (every 4 Monday-start weeks). */
export function seasonIndex(now: number): number {
  return Math.floor(weekId(dayNumber(now)) / SEASON_WEEKS);
}

const FIRST = seasonIndex(Date.UTC(2026, 11, 2));

/** Season number shown to players (1, 2, 3, ...). */
export function seasonNumber(index: number): number {
  return index - FIRST + 1;
}

/** Start (ms) of a season: the Monday 00:00 UTC that begins its first week. */
export function seasonStartMs(index: number): number {
  return (index * SEASON_WEEKS * 7 - 3) * DAY_MS;
}

export function seasonEndMs(index: number): number {
  return seasonStartMs(index) + SEASON_WEEKS * WEEK_MS;
}

/** End-of-season titles by rank among nearby players. Kept for good with the season number. */
export const SEASON_TITLES = ['Season Prime', 'Season Keeper', 'Season Captain'] as const;

export function seasonTitle(rank: number): string | null {
  return SEASON_TITLES[rank - 1] ?? null;
}

/** Base looks a season finish unlocks: #1 gets Prime Crown, the top 3 get Signal Halo. */
export function seasonSkins(rank: number): string[] {
  if (rank === 1) return ['season_crown', 'season_halo'];
  if (rank >= 2 && rank <= 3) return ['season_halo'];
  return [];
}
