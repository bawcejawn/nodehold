// Deterministic async raids (NODEHOLD_OUTLINE.md section 2.5). No randomness.

export const STANCES = ['strike', 'siege', 'swarm'] as const;
export type Stance = (typeof STANCES)[number];
export type DefenseMix = 'walls_heavy' | 'turrets_heavy' | 'balanced';

export function isStance(value: unknown): value is Stance {
  return typeof value === 'string' && (STANCES as readonly string[]).includes(value);
}

export function defenseMix(wallsLevel: number, turretsLevel: number): DefenseMix {
  if (wallsLevel > turretsLevel + 1) return 'walls_heavy';
  if (turretsLevel > wallsLevel + 1) return 'turrets_heavy';
  return 'balanced';
}

const STANCE_TABLE: Record<DefenseMix, Record<Stance, number>> = {
  walls_heavy: { strike: 125, siege: 85, swarm: 100 },
  turrets_heavy: { strike: 85, siege: 125, swarm: 100 },
  balanced: { strike: 100, siege: 100, swarm: 115 },
};

/** Stance multiplier in percent. Revenge adds +10. */
export function stancePct(stance: Stance, mix: DefenseMix, revenge = false): number {
  return STANCE_TABLE[mix][stance] + (revenge ? 10 : 0);
}

export function attackPower(raidCampLevel: number, pct: number): number {
  return raidCampLevel * 10 * pct;
}

export function defensePower(wallsLevel: number, turretsLevel: number): number {
  return (wallsLevel * 6 + turretsLevel * 8) * 100;
}

export interface RaidInput {
  attackerRaidCampLevel: number;
  stance: Stance;
  revenge: boolean;
  defenderWallsLevel: number;
  defenderTurretsLevel: number;
  defenderCore: number;
  defenderPulse: number;
  defenderProtectPct: number;
  /** Node mod bonuses, in percent. */
  attackBonusPct?: number;
  defenseBonusPct?: number;
}

export interface RaidOutcome {
  winner: 'attacker' | 'defender';
  mix: DefenseMix;
  stancePct: number;
  attack: number;
  defense: number;
  lootPct: number;
  lootCore: number;
  lootPulse: number;
  defenseRewardCore: number;
}

/** Loot percent band: 10 + floor(5 * (attack - defense) / defense), clipped to 10..20. */
export function lootPercent(attack: number, defense: number): number {
  const raw = 10 + Math.floor((5 * (attack - defense)) / defense);
  return Math.max(10, Math.min(20, raw));
}

export function defenseReward(wallsLevel: number, turretsLevel: number): number {
  return 20 * wallsLevel + 20 * turretsLevel;
}

export function resolveRaid(input: RaidInput): RaidOutcome {
  const mix = defenseMix(input.defenderWallsLevel, input.defenderTurretsLevel);
  const pct = stancePct(input.stance, mix, input.revenge);
  const attack = Math.floor((attackPower(input.attackerRaidCampLevel, pct) * (100 + (input.attackBonusPct ?? 0))) / 100);
  const defense = Math.floor((defensePower(input.defenderWallsLevel, input.defenderTurretsLevel) * (100 + (input.defenseBonusPct ?? 0))) / 100);

  if (attack > defense) {
    const lootPct = lootPercent(attack, defense);
    const unprotectedCore = Math.floor((input.defenderCore * (100 - input.defenderProtectPct)) / 100);
    const lootCore = Math.min(200 * input.attackerRaidCampLevel, Math.floor((unprotectedCore * lootPct) / 100));
    const unprotectedPulse = Math.floor((input.defenderPulse * (100 - input.defenderProtectPct)) / 100);
    const lootPulse = Math.min(10 * input.attackerRaidCampLevel, Math.floor((unprotectedPulse * 8) / 100));
    return { winner: 'attacker', mix, stancePct: pct, attack, defense, lootPct, lootCore, lootPulse, defenseRewardCore: 0 };
  }

  return {
    winner: 'defender',
    mix,
    stancePct: pct,
    attack,
    defense,
    lootPct: 0,
    lootCore: 0,
    lootPulse: 0,
    defenseRewardCore: defenseReward(input.defenderWallsLevel, input.defenderTurretsLevel),
  };
}

/** A non-spoiler hint for the raid confirm screen. */
export function strengthHint(attack: number, defense: number): 'stronger' | 'even' | 'weaker' {
  if (attack * 100 >= defense * 115) return 'stronger';
  if (attack * 100 <= defense * 90) return 'weaker';
  return 'even';
}
