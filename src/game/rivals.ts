// Rivals: Signal Rating, a weekly score from raids. Titles only, never prizes.
import { DAY_MS, dayNumber, weekId } from './rules';
import { raidStars } from './replay';

export interface RaidRecord {
  attackerId: string;
  defenderId: string;
  attack: number;
  defense: number;
  winner: 'attacker' | 'defender';
  revenge: boolean;
}

/** Signal Rating points one raid gives a node. */
export function signalPoints(r: RaidRecord, nodeId: string): number {
  if (r.attackerId === nodeId) {
    if (r.winner !== 'attacker') return -3;
    return raidStars(r.attack, r.defense, true) * 10 + (r.revenge ? 5 : 0);
  }
  if (r.defenderId === nodeId) return r.winner === 'defender' ? 8 : -4;
  return 0;
}

/** Signal Rating points for each Glitch Hunter zapped this week. */
export const ZAP_SIGNAL_POINTS = 6;

/** This week's rating: never below zero. Zapped hunters add a little on top of raids. */
export function signalRating(raids: readonly RaidRecord[], nodeId: string, zaps = 0, bounties = 0): number {
  return Math.max(0, raids.reduce((s, r) => s + signalPoints(r, nodeId), 0) + ZAP_SIGNAL_POINTS * zaps + WANTED_SIGNAL_POINTS * bounties);
}

/** Start (ms) of the Monday-to-Sunday UTC week that contains `now`. */
export function weekStartMs(now: number): number {
  const day = dayNumber(now);
  return (weekId(day) * 7 - 3) * DAY_MS;
}

/** Weekly titles by rank among nearby nodes. Just a name on the board. */
export const WEEK_TITLES = ['Sector Prime', 'Signal Keeper', 'Relay Captain'] as const;

export function weekTitle(rank: number): string | null {
  return WEEK_TITLES[rank - 1] ?? null;
}

// Wanted: the nearby node with the most raid wins this week gets a bounty on its head (one win is enough).
// Beat it and the game pays you a bounty (never taken from anyone) plus Signal Rating. Once a day per target.
export const WANTED_MIN_WINS = 1;
export const WANTED_SIGNAL_POINTS = 10;

export function wantedBounty(nodeCoreLevel: number): number {
  return 150 * Math.max(1, nodeCoreLevel);
}
