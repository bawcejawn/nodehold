// Daily missions, the training drill and the "next best upgrade" hint (v2 Phase 1).
// Pure functions, integer math, no randomness. The daily set rotates by UTC day,
// so every player sees the same missions on the same day.

import { type BuildingType, MAX_LEVEL, upgradeCost } from './buildings';
import { type RaidOutcome, type Stance, resolveRaid } from './combat';

export type Counter = 'upgrades' | 'moves' | 'scouted' | 'raids' | 'wins' | 'counter_wins';

export const COUNTERS: readonly Counter[] = ['upgrades', 'moves', 'scouted', 'raids', 'wins', 'counter_wins'];

export interface MissionDef {
  id: string;
  title: string;
  counter: Counter;
  goal: number;
}

/** Four slots; each slot rotates between two missions by day. */
const SLOTS: readonly (readonly [MissionDef, MissionDef])[] = [
  [
    { id: 'upgrade1', title: 'Upgrade a building', counter: 'upgrades', goal: 1 },
    { id: 'upgrade2', title: 'Upgrade 2 buildings', counter: 'upgrades', goal: 2 },
  ],
  [
    { id: 'scout2', title: 'Walk up to 2 bases in the Wastes', counter: 'scouted', goal: 2 },
    { id: 'shards2', title: 'Pick up 2 data shards', counter: 'moves', goal: 2 },
  ],
  [
    { id: 'raid2', title: 'Send 2 raids', counter: 'raids', goal: 2 },
    { id: 'raid3', title: 'Use all 3 raids', counter: 'raids', goal: 3 },
  ],
  [
    { id: 'win1', title: 'Win a raid', counter: 'wins', goal: 1 },
    { id: 'counter1', title: 'Win a raid with the stance that counters the base', counter: 'counter_wins', goal: 1 },
  ],
];

export const MISSIONS_PER_DAY = SLOTS.length;
/** Bit in claimed_mask for the all-done bonus. */
export const BONUS_BIT = 1 << MISSIONS_PER_DAY;

/** The four missions for a UTC day number. */
export function missionsForDay(day: number): MissionDef[] {
  return SLOTS.map((pair, i) => pair[(Math.floor(day / (i + 1)) + i) % 2] as MissionDef);
}

/** Core for one mission scales with Node Core so it stays worth doing. */
export function missionRewardCore(nodeCoreLevel: number): number {
  return 100 * nodeCoreLevel;
}
export const MISSION_REWARD_PULSE = 2;

export function bonusRewardCore(nodeCoreLevel: number): number {
  return 250 * nodeCoreLevel;
}
export const BONUS_REWARD_PULSE = 5;

export type DailyCounters = Record<Counter, number>;

export function emptyCounters(): DailyCounters {
  return { upgrades: 0, moves: 0, scouted: 0, raids: 0, wins: 0, counter_wins: 0 };
}

export interface MissionStatus extends MissionDef {
  index: number;
  progress: number;
  done: boolean;
  claimed: boolean;
}

export function missionStatus(day: number, counters: DailyCounters, claimedMask: number): MissionStatus[] {
  return missionsForDay(day).map((m, index) => {
    const progress = Math.min(m.goal, counters[m.counter]);
    return { ...m, index, progress, done: progress >= m.goal, claimed: (claimedMask & (1 << index)) !== 0 };
  });
}

export type ClaimCheck =
  | { ok: true; bit: number; core: number; pulse: number }
  | { ok: false; reason: 'unknown' | 'not_done' | 'claimed' };

/** Whether mission `index` (0..3) or the bonus (index 4) can be claimed now. */
export function checkClaim(day: number, counters: DailyCounters, claimedMask: number, index: number, nodeCoreLevel: number): ClaimCheck {
  if (!Number.isInteger(index) || index < 0 || index > MISSIONS_PER_DAY) return { ok: false, reason: 'unknown' };
  const bit = 1 << index;
  if ((claimedMask & bit) !== 0) return { ok: false, reason: 'claimed' };
  const list = missionStatus(day, counters, claimedMask);
  if (index === MISSIONS_PER_DAY) {
    if (!list.every((m) => m.claimed)) return { ok: false, reason: 'not_done' };
    return { ok: true, bit, core: bonusRewardCore(nodeCoreLevel), pulse: BONUS_REWARD_PULSE };
  }
  if (!(list[index] as MissionStatus).done) return { ok: false, reason: 'not_done' };
  return { ok: true, bit, core: missionRewardCore(nodeCoreLevel), pulse: MISSION_REWARD_PULSE };
}

/** True when the stance was the one that counters the defender's mix (125, or 115 for Swarm on balanced). */
export function isCounterStance(outcome: Pick<RaidOutcome, 'stancePct'>, revenge: boolean): boolean {
  return outcome.stancePct - (revenge ? 10 : 0) >= 115;
}

// ---------- training drill ----------

/** One-time Core reward for the first drill win. */
export const DRILL_REWARD_CORE = 150;

/**
 * A walls-heavy training target scaled to your Raid Camp: Walls 2 x camp, no Turrets.
 * Defense is 1,200 x camp. Strike (125%) wins with 1,250 x camp; Swarm and Siege fall short.
 * So the drill teaches that the right stance matters.
 */
export function drillTarget(raidCampLevel: number): { walls: number; turrets: number } {
  return { walls: 2 * raidCampLevel, turrets: 0 };
}

export function resolveDrill(raidCampLevel: number, stance: Stance, attackBonusPct = 0): RaidOutcome {
  const t = drillTarget(raidCampLevel);
  return resolveRaid({
    attackerRaidCampLevel: raidCampLevel,
    stance,
    revenge: false,
    defenderWallsLevel: t.walls,
    defenderTurretsLevel: t.turrets,
    defenderCore: 0,
    defenderPulse: 0,
    defenderProtectPct: 100,
    attackBonusPct,
  });
}

// ---------- next best upgrade ----------

export interface SuggestInput {
  levels: Record<BuildingType, number>;
  corePerHour: number;
  core: number;
  vaultCapacity: number;
}

export interface Suggestion {
  type: BuildingType;
  reason: string;
}

const PRIORITY: readonly BuildingType[] = ['generator', 'raid_camp', 'vault', 'walls', 'turrets', 'pulse_beacon'];

/**
 * A plain hint, not a rule: the Vault when it would fill within 6 hours,
 * otherwise the first building still below Node Core in a sensible order,
 * otherwise Node Core to raise the cap.
 */
export function suggestUpgrade(s: SuggestInput): Suggestion | null {
  const nc = s.levels.node_core;
  const hoursToFull = s.corePerHour > 0 ? (s.vaultCapacity - s.core) / s.corePerHour : Infinity;
  if (s.levels.vault < nc && hoursToFull < 6) return { type: 'vault', reason: 'Your Vault fills up soon. A bigger Vault keeps more Core.' };
  for (const t of PRIORITY) {
    if (s.levels[t] < nc) return { type: t, reason: REASONS[t] };
  }
  if (nc < MAX_LEVEL) {
    const cost = upgradeCost(nc + 1);
    if (cost > s.vaultCapacity && s.levels.vault < MAX_LEVEL) {
      return { type: 'vault', reason: 'Your Vault cannot hold enough Core for the next Node Core. Grow the Vault first.' };
    }
    return { type: 'node_core', reason: 'Everything is at the Node Core level. Raise Node Core to unlock the next level for all buildings.' };
  }
  return null;
}

const REASONS: Record<BuildingType, string> = {
  node_core: 'Raise the level cap for every building.',
  generator: 'More Core every hour, even while you are away.',
  vault: 'Hold more Core and keep a bigger share safe from raids.',
  walls: 'Harder to raid. Mix Walls and Turrets so no stance has an easy counter.',
  turrets: 'Harder to raid. Mix Walls and Turrets so no stance has an easy counter.',
  raid_camp: 'Stronger raids, and more range at levels 4 and 7.',
  pulse_beacon: 'More Pulse every hour, and a small Core bonus.',
};

