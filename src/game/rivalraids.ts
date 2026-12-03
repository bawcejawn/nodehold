// Rival crews: the computer-run bases in your Wastes raid you on a fixed schedule while you play or are away.
// Deterministic (hashed from your id and the time slot), never random, never bought. Only Core is taken.
import type { Stance } from './combat';

/** One possible rival raid per slot. */
export const RIVAL_SLOT_MS = 8 * 3_600_000;
/** How far back a catch-up looks (3 slots = 24 hours). */
export const RIVAL_CATCHUP_SLOTS = 3;
/** Percent of slots that bring a raid. */
export const RIVAL_RAID_PCT = 55;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

export interface RivalRaidPlan {
  slot: number;
  /** When the raid lands. */
  at: number;
  stance: Stance;
  /** Attack swing in percent, -10 to +39. */
  bonusPct: number;
  /** Which nearby rival crew attacks (index into the list, modulo its length). */
  pick: number;
}

const STANCES: readonly Stance[] = ['strike', 'siege', 'swarm'];

/** The raid (if any) planned for this player in this slot. */
export function rivalRaidPlan(playerId: string, slot: number): RivalRaidPlan | null {
  const h = hash(`${playerId}:${slot}`);
  if (h % 100 >= RIVAL_RAID_PCT) return null;
  const h2 = hash(`${slot}:${playerId}:crew`);
  return {
    slot,
    at: slot * RIVAL_SLOT_MS + (h2 % (RIVAL_SLOT_MS - 60_000)),
    stance: STANCES[(h2 >>> 8) % 3] as Stance,
    bonusPct: -10 + ((h2 >>> 12) % 50),
    pick: h2 >>> 20,
  };
}

export function rivalSlot(now: number): number {
  return Math.floor(now / RIVAL_SLOT_MS);
}

/**
 * Raids due between the last synced slot and now, oldest first, and the slot to save as synced.
 * A raid whose time has not come yet stays pending (its slot is not marked done).
 */
export function dueRivalRaids(playerId: string, lastSlot: number, now: number): { raids: RivalRaidPlan[]; synced: number } {
  const cur = rivalSlot(now);
  const raids: RivalRaidPlan[] = [];
  let synced = lastSlot;
  for (let s = Math.max(lastSlot + 1, cur - RIVAL_CATCHUP_SLOTS + 1); s <= cur; s++) {
    const plan = rivalRaidPlan(playerId, s);
    if (plan && plan.at > now) break;
    if (plan) raids.push(plan);
    synced = s;
  }
  return { raids, synced };
}

/** Real neighbours at which rival crews stop raiding you: they step back as real players fill your Wastes. */
export const CREW_STEP_BACK_AT = 10;

/**
 * Whether a planned crew raid still happens with this many real players nearby.
 * 0 real neighbours: every planned raid. Each real neighbour drops about a tenth of them; 10 or more: none.
 */
export function crewRaidKept(slot: number, realNeighbours: number): boolean {
  if (realNeighbours <= 0) return true;
  if (realNeighbours >= CREW_STEP_BACK_AT) return false;
  return (((slot * 7919) % CREW_STEP_BACK_AT) + CREW_STEP_BACK_AT) % CREW_STEP_BACK_AT >= realNeighbours;
}

/** When the next planned crew raid lands (looking up to two days ahead), or null. Crews may still step back. */
export function nextRivalRaidAt(playerId: string, now: number): number | null {
  const cur = rivalSlot(now);
  for (let s = cur; s <= cur + 6; s++) {
    const plan = rivalRaidPlan(playerId, s);
    if (plan && plan.at > now) return plan.at;
  }
  return null;
}
