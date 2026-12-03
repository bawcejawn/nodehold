// Node Rank (v2 overhaul): every building level you add raises your rank by one,
// and every rank pays a fixed reward once. Fixed amounts, shown up front: no luck.

import { BUILDING_TYPES, type BuildingType } from './buildings';

export const INTRO_REWARD_CORE = 200;

export function nodeRank(levels: Record<BuildingType, number>): number {
  let r = 1;
  for (const t of BUILDING_TYPES) r += levels[t] - 1;
  return r;
}

/** Always less than the upgrade that earned the rank, so upgrades cost more than they pay back. */
export function rankRewardCore(rank: number): number {
  return 20 * rank + 30;
}

export function rankRewardPulse(rank: number): number {
  return rank % 5 === 0 ? 10 : 2;
}

/** Ranks reached but not yet collected (rank 1 has no reward). */
export function pendingRanks(rank: number, claimed: ReadonlySet<string>): number[] {
  const out: number[] = [];
  for (let r = 2; r <= rank; r++) if (!claimed.has(`rank:${r}`)) out.push(r);
  return out;
}
