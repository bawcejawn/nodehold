// The battle setup for a rival crew attacking a player's real base (raids while away, and the layout test).
import { type BattleSetup, type Layout, armyFor, battleSetup, crewBonusPct, crewTroops } from '../game';
import type { PlayerRow } from './player';

export function crewSetup(p: PlayerRow, layout: Layout, defensePct: number, planBonusPct: number): BattleSetup {
  // The crew keeps pace with you: it fights at your Node Core level.
  const grow = Math.min(8, Math.max(1, p.node_core_lvl));
  const bonus = crewBonusPct(planBonusPct);
  const attackPct = { strike: bonus, siege: bonus, swarm: bonus };
  return battleSetup({
    layout,
    levels: {
      node_core: p.node_core_lvl,
      generator: p.generator_lvl,
      vault: p.vault_lvl,
      walls: p.walls_lvl,
      turrets: p.turrets_lvl,
      raid_camp: p.raid_camp_lvl,
      pulse_beacon: p.pulse_beacon_lvl,
    },
    defensePct,
    attackerCampLevel: grow,
    attackPct,
    owned: crewTroops(armyFor(grow, attackPct), grow, layout),
  });
}
