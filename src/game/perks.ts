// Node mods: each new level of Raid Camp, Walls or Turrets lets you pick one of
// two permanent mods. Small, stacking percentages, so choices shape your node.
import type { BuildingType } from './buildings';

export const MOD_BUILDINGS = ['raid_camp', 'walls', 'turrets'] as const;
export type ModBuilding = (typeof MOD_BUILDINGS)[number];

export interface ModEffect {
  attackPct?: number;
  defensePct?: number;
  /** Extra Core from gyms, data shards and computer outposts (never from players). */
  salvagePct?: number;
  /** Extra share of your Core kept safe from raids. */
  protectPct?: number;
}

export interface ModOption {
  id: string;
  name: string;
  text: string;
  effect: ModEffect;
}

export const MODS: Record<ModBuilding, readonly [ModOption, ModOption]> = {
  raid_camp: [
    { id: 'overdrive', name: 'Overdrive', text: '+3% attack in every raid and gym fight.', effect: { attackPct: 3 } },
    { id: 'salvager', name: 'Salvager', text: '+15% Core from gyms, data shards and outposts.', effect: { salvagePct: 15 } },
  ],
  walls: [
    { id: 'hardened', name: 'Hardened plating', text: '+3% defense when raided.', effect: { defensePct: 3 } },
    { id: 'deep_vault', name: 'Deep vault', text: '+2% of your Core kept safe from raids.', effect: { protectPct: 2 } },
  ],
  turrets: [
    { id: 'targeting', name: 'Targeting AI', text: '+3% defense when raided.', effect: { defensePct: 3 } },
    { id: 'counter_battery', name: 'Counter-battery', text: '+2% attack in every raid and gym fight.', effect: { attackPct: 2 } },
  ],
};

export function isModBuilding(b: string): b is ModBuilding {
  return (MOD_BUILDINGS as readonly string[]).includes(b);
}

export interface ModPick {
  building: ModBuilding;
  level: number;
  choice: 0 | 1;
}

export interface ModBonuses {
  attackPct: number;
  defensePct: number;
  salvagePct: number;
  protectPct: number;
}

export function modBonuses(picks: readonly ModPick[]): ModBonuses {
  const out: ModBonuses = { attackPct: 0, defensePct: 0, salvagePct: 0, protectPct: 0 };
  for (const p of picks) {
    const e = MODS[p.building][p.choice].effect;
    out.attackPct += e.attackPct ?? 0;
    out.defensePct += e.defensePct ?? 0;
    out.salvagePct += e.salvagePct ?? 0;
    out.protectPct += e.protectPct ?? 0;
  }
  return out;
}

/** Levels that have a mod to pick and have not been picked yet (level 2 and up). */
export function pendingMods(levels: Record<BuildingType, number>, picks: readonly ModPick[]): { building: ModBuilding; level: number }[] {
  const taken = new Set(picks.map((p) => `${p.building}:${p.level}`));
  const out: { building: ModBuilding; level: number }[] = [];
  for (const b of MOD_BUILDINGS) {
    for (let l = 2; l <= levels[b]; l++) if (!taken.has(`${b}:${l}`)) out.push({ building: b, level: l });
  }
  return out;
}

/** value raised by pct percent, rounded down. */
export function boosted(value: number, pct: number): number {
  return Math.floor((value * (100 + pct)) / 100);
}

/** Share of Core kept safe from raids with mods, capped at 75%. */
export function protectWithMods(basePct: number, bonusPct: number): number {
  return Math.min(75, basePct + bonusPct);
}
