// Building rules from NODEHOLD_OUTLINE.md section 2.2. Integer math only.

export const BUILDING_TYPES = [
  'node_core',
  'generator',
  'vault',
  'walls',
  'turrets',
  'raid_camp',
  'pulse_beacon',
] as const;

export type BuildingType = (typeof BUILDING_TYPES)[number];

export const MAX_LEVEL = 8;

export const BUILDING_NAMES: Record<BuildingType, string> = {
  node_core: 'Node Core',
  generator: 'Generator',
  vault: 'Vault',
  walls: 'Walls',
  turrets: 'Turrets',
  raid_camp: 'Raid Camp',
  pulse_beacon: 'Pulse Beacon',
};

/** Cost to reach level n = round(150 * 2.2^(n-2)), n = 2..8, precomputed as integers. */
const UPGRADE_COSTS: readonly number[] = [150, 330, 726, 1597, 3514, 7730, 17007];

const VAULT_CAPACITY: readonly number[] = [3000, 4500, 6500, 9500, 14000, 21000, 33000, 50000];
const VAULT_PROTECT_PCT: readonly number[] = [30, 32, 34, 36, 40, 44, 50, 55];

export function isBuildingType(value: string): value is BuildingType {
  return (BUILDING_TYPES as readonly string[]).includes(value);
}

function checkLevel(level: number): void {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new RangeError(`level must be an integer from 1 to ${MAX_LEVEL}, got ${level}`);
  }
}

/** Core needed to go from level (n - 1) to level n. */
export function upgradeCost(targetLevel: number): number {
  checkLevel(targetLevel);
  if (targetLevel < 2) throw new RangeError('level 1 has no upgrade cost');
  return UPGRADE_COSTS[targetLevel - 2] as number;
}

/** Total Core to take one building from level 1 to the target level. */
export function totalCostToReach(targetLevel: number): number {
  checkLevel(targetLevel);
  let sum = 0;
  for (let n = 2; n <= targetLevel; n++) sum += upgradeCost(n);
  return sum;
}

export function generatorCorePerHour(level: number): number {
  checkLevel(level);
  return 60 * level;
}

export function vaultCapacity(level: number): number {
  checkLevel(level);
  return VAULT_CAPACITY[level - 1] as number;
}

export function vaultProtectPct(level: number): number {
  checkLevel(level);
  return VAULT_PROTECT_PCT[level - 1] as number;
}

export function wallsDefense(level: number): number {
  checkLevel(level);
  return 6 * level;
}

export function turretsDefense(level: number): number {
  checkLevel(level);
  return 8 * level;
}

export function raidCampAttack(level: number): number {
  checkLevel(level);
  return 10 * level;
}

export function scoutRange(raidCampLevel: number): number {
  checkLevel(raidCampLevel);
  return 1 + Math.floor((raidCampLevel - 1) / 3);
}

export function beaconPulsePerHour(level: number): number {
  checkLevel(level);
  return 2 * level;
}

/** Beacon Core-rate bonus in basis points: 50 * (level - 1). */
export function beaconBoostBp(level: number): number {
  checkLevel(level);
  return 50 * (level - 1);
}

export type UpgradeCheck =
  | { ok: true; cost: number; nextLevel: number }
  | { ok: false; reason: 'max_level' | 'node_core_gate' | 'not_enough_core'; cost?: number; nextLevel?: number };

/**
 * Whether a building can be upgraded. Other buildings cannot go above the current
 * Node Core level. Node Core itself has no gate except the max level.
 */
export function checkUpgrade(
  type: BuildingType,
  currentLevel: number,
  nodeCoreLevel: number,
  coreAvailable: number,
): UpgradeCheck {
  checkLevel(currentLevel);
  if (currentLevel >= MAX_LEVEL) return { ok: false, reason: 'max_level' };
  const nextLevel = currentLevel + 1;
  const cost = upgradeCost(nextLevel);
  if (type !== 'node_core' && nextLevel > nodeCoreLevel) {
    return { ok: false, reason: 'node_core_gate', cost, nextLevel };
  }
  if (coreAvailable < cost) return { ok: false, reason: 'not_enough_core', cost, nextLevel };
  return { ok: true, cost, nextLevel };
}

/** One short effect line for a building tile, e.g. "120 Core/hour". */
export function effectLine(type: BuildingType, level: number): string {
  switch (type) {
    case 'node_core':
      return `Other buildings up to level ${level}`;
    case 'generator':
      return `${generatorCorePerHour(level)} Core/hour`;
    case 'vault':
      return `Holds ${vaultCapacity(level).toLocaleString('en-US')} · ${vaultProtectPct(level)}% safe`;
    case 'walls':
      return `${wallsDefense(level)} defense`;
    case 'turrets':
      return `${turretsDefense(level)} defense`;
    case 'raid_camp':
      return `${raidCampAttack(level)} attack · range ${scoutRange(level)}`;
    case 'pulse_beacon':
      return `${beaconPulsePerHour(level)} Pulse/hour`;
  }
}
