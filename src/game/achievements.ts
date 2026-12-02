// Achievements: long goals in three tiers, each paying a one-time fixed reward.
export type AchievementId = 'stars' | 'perfect' | 'defense' | 'nodecore' | 'league' | 'squad';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  /** What to do, with {goal} for the number. */
  text: string;
  goals: readonly [number, number, number];
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'stars', name: 'Star Collector', text: 'Win {goal} stars in attacks', goals: [10, 50, 200] },
  { id: 'perfect', name: 'Flawless', text: 'Three-star wins: {goal}', goals: [1, 10, 40] },
  { id: 'defense', name: 'Hold the Line', text: 'Hold off {goal} attacks on your base', goals: [3, 15, 60] },
  { id: 'nodecore', name: 'Core Architect', text: 'Reach Node Core level {goal}', goals: [4, 6, 8] },
  { id: 'league', name: 'Climber', text: 'Reach {goal} trophies', goals: [300, 600, 1500] },
  { id: 'squad', name: 'Squad Builder', text: 'Own {goal} different units', goals: [3, 5, 8] },
];

export const ACHIEVEMENT_REWARDS: readonly { core: number; pulse: number }[] = [
  { core: 300, pulse: 3 },
  { core: 1000, pulse: 8 },
  { core: 3000, pulse: 20 },
];

export function achievementKey(id: AchievementId, tier: number): string {
  return `ach:${id}:${tier}`;
}

export function isAchievementId(s: string): s is AchievementId {
  return ACHIEVEMENTS.some((a) => a.id === s);
}

/** Tiers already claimed, from the claimed keys. */
export function claimedTiers(id: AchievementId, keys: ReadonlySet<string>): number {
  let n = 0;
  while (n < 3 && keys.has(achievementKey(id, n))) n++;
  return n;
}
