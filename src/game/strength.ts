// Node Power: one number for how strong your node is, attack plus defense.
// Upgrades, mods, units and your base layout all raise it.
import type { Stance } from './combat';
import { attackPower, defensePower } from './combat';

export interface StrengthInput {
  raidCampLevel: number;
  wallsLevel: number;
  turretsLevel: number;
  /** Attack bonus per stance from mods and units, in percent. */
  attackPct: Record<Stance, number>;
  /** Defense bonus from mods and units, in percent. */
  defensePct: number;
  /** Layout bonus per stance, in percent. */
  layoutPct: Record<Stance, number>;
}

export interface Strength {
  /** Your best raid attack against an even base. */
  attack: number;
  /** Your defense, with the layout bonus averaged over the three stances. */
  defense: number;
  /** Node Power: (attack + defense) / 10. */
  power: number;
}

const STANCES: Stance[] = ['strike', 'siege', 'swarm'];

export function nodeStrength(s: StrengthInput): Strength {
  const attack = Math.max(...STANCES.map((st) => Math.floor((attackPower(s.raidCampLevel, 100) * (100 + s.attackPct[st])) / 100)));
  const layoutAvg = Math.floor(STANCES.reduce((sum, st) => sum + s.layoutPct[st], 0) / STANCES.length);
  const defense = Math.floor((defensePower(s.wallsLevel, s.turretsLevel) * (100 + s.defensePct + layoutAvg)) / 100);
  return { attack, defense, power: Math.round((attack + defense) / 10) };
}
