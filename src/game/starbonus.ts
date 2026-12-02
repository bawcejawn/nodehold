// Daily Star Bonus: win 5 stars from attacks today for a fixed reward. Same for everyone, no randomness.
export const STAR_BONUS_GOAL = 5;

export function starBonusReward(nodeCoreLevel: number): { core: number; pulse: number } {
  return { core: 300 * Math.max(1, nodeCoreLevel), pulse: 8 };
}
