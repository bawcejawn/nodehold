// Units: raiders and defenders you find in the Wastes and level up.
// Finds are fixed by day and place (the same for everyone), always free, never bought.
import type { Stance } from './combat';
import type { ModBonuses } from './perks';

export const UNIT_KINDS = ['dart', 'ram', 'mite', 'relay', 'bulwark', 'sentry', 'crab', 'mirror'] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];
export const UNIT_MAX_LEVEL = 5;
export const SQUAD_SLOTS = 3;
export const STRAYS_PER_DAY = 4;

export interface UnitInfo {
  kind: UnitKind;
  name: string;
  role: 'raider' | 'defender';
  text: string;
  /** Percent per level. */
  attack?: Partial<Record<Stance, number>>;
  defense?: number;
  protect?: number;
}

export const UNITS: Record<UnitKind, UnitInfo> = {
  dart: { kind: 'dart', name: 'Spark Dart', role: 'raider', text: '+3% Strike attack per level.', attack: { strike: 3 } },
  ram: { kind: 'ram', name: 'Breach Ram', role: 'raider', text: '+3% Siege attack per level.', attack: { siege: 3 } },
  mite: { kind: 'mite', name: 'Mite Swarm', role: 'raider', text: '+3% Swarm attack per level.', attack: { swarm: 3 } },
  relay: { kind: 'relay', name: 'Relay Drone', role: 'raider', text: '+1% attack with every stance per level.', attack: { strike: 1, siege: 1, swarm: 1 } },
  bulwark: { kind: 'bulwark', name: 'Bulwark Bot', role: 'defender', text: '+2% defense per level.', defense: 2 },
  sentry: { kind: 'sentry', name: 'Arc Sentry', role: 'defender', text: '+2% defense per level.', defense: 2 },
  crab: { kind: 'crab', name: 'Patch Crab', role: 'defender', text: '+1% of your Core kept safe per level.', protect: 1 },
  mirror: { kind: 'mirror', name: 'Mirror Node', role: 'defender', text: '+1% defense and +1% safe Core per level.', defense: 1, protect: 1 },
};

/** Each zone's warden drops this unit the first time you beat it. */
export const WARDEN_DROPS: readonly UnitKind[] = ['bulwark', 'ram', 'sentry', 'relay'];
/** Every new node starts with these two. */
export const STARTER_UNITS: readonly UnitKind[] = ['dart', 'bulwark'];

export function isUnitKind(k: string): k is UnitKind {
  return (UNIT_KINDS as readonly string[]).includes(k);
}

export interface OwnedUnit {
  kind: UnitKind;
  level: number;
  /** Extra finds of the same unit, used to level up. */
  copies: number;
  equipped: boolean;
}

/** Copies and Core to go from level to level + 1. */
export function unitLevelCost(level: number): { copies: number; core: number } | null {
  if (level >= UNIT_MAX_LEVEL) return null;
  return { copies: level, core: 150 * level * level };
}

/** Combined attack (per stance), defense, safe Core and salvage from mods and equipped units. */
export interface Power {
  attackPct: Record<Stance, number>;
  defensePct: number;
  protectPct: number;
  salvagePct: number;
}

export function combinePower(mods: ModBonuses, units: readonly OwnedUnit[], extraAttackPct = 0): Power {
  const a = mods.attackPct + extraAttackPct;
  const p: Power = {
    attackPct: { strike: a, siege: a, swarm: a },
    defensePct: mods.defensePct,
    protectPct: mods.protectPct,
    salvagePct: mods.salvagePct,
  };
  for (const u of units) {
    if (!u.equipped) continue;
    const info = UNITS[u.kind];
    for (const s of ['strike', 'siege', 'swarm'] as const) p.attackPct[s] += (info.attack?.[s] ?? 0) * u.level;
    p.defensePct += (info.defense ?? 0) * u.level;
    p.protectPct += (info.protect ?? 0) * u.level;
  }
  return p;
}

/** Can one more unit of this role be equipped? */
export function hasFreeSlot(units: readonly OwnedUnit[], role: UnitInfo['role']): boolean {
  return units.filter((u) => u.equipped && UNITS[u.kind].role === role).length < SQUAD_SLOTS;
}

/** Which unit stands at stray spot i on a day. */
export function strayKind(day: number, i: number): UnitKind {
  let h = Math.imul((day % 100000) + 17, 2654435761) ^ Math.imul(i + 3, 40503);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h ^= h >>> 13;
  return UNIT_KINDS[(h >>> 0) % UNIT_KINDS.length] as UnitKind;
}

/** Each unit changes form at level 3 and level 5: a new name and a new look. No extra power beyond its level. */
export const UNIT_FORM_LEVELS = [3, 5] as const;

export const UNIT_FORMS: Record<UnitKind, readonly [string, string, string]> = {
  dart: ['Spark Dart', 'Arc Lance', 'Storm Comet'],
  ram: ['Breach Ram', 'Siege Hammer', 'Bastion Breaker'],
  mite: ['Mite Swarm', 'Hive Cluster', 'Nanocloud'],
  relay: ['Relay Drone', 'Uplink Hawk', 'Mesh Overseer'],
  bulwark: ['Bulwark Bot', 'Aegis Frame', 'Citadel Core'],
  sentry: ['Arc Sentry', 'Tesla Spire', 'Storm Bastion'],
  crab: ['Patch Crab', 'Hotfix Hermit', 'Kernel Colossus'],
  mirror: ['Mirror Node', 'Prism Node', 'Echo Lattice'],
};

/** 0, 1 or 2: which form a unit at this level has. */
export function unitForm(level: number): 0 | 1 | 2 {
  return level >= 5 ? 2 : level >= 3 ? 1 : 0;
}

export function unitFormName(kind: UnitKind, level: number): string {
  return UNIT_FORMS[kind][unitForm(level)];
}
