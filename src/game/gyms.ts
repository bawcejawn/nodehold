// Gyms and the training drill use the same troop-drop battle as raids. One combat system.
// In a gym the outpost lends you a full camp of troops for free: energy is the limit, not your army.
import { type BattleSetup, battleSetup } from './battle';
import type { Stance } from './combat';
import { campaignStage } from './campaign';
import { type Cell, type Layout, LAYOUT_SIZE, defaultLayout } from './layout';

/** Building level of a gym's base (1 to 8). */
export function gymLevel(stage: number): number {
  return Math.min(8, 1 + Math.floor((stage - 1) / 5));
}

function turn(c: Cell, times: number): Cell {
  let p = c;
  for (let i = 0; i < times % 4; i++) p = { x: LAYOUT_SIZE - 1 - p.y, y: p.x };
  return p;
}

/** Each gym turns the balanced layout a different way, so its weak side moves around. */
export function gymLayout(stage: number): Layout {
  const L = gymLevel(stage);
  const base = defaultLayout(L, L, L);
  const t = (stage * 3) % 4;
  const r = (c: Cell) => turn(c, t);
  return { walls: base.walls.map(r), turrets: base.turrets.map(r), towers: (base.towers ?? []).map(r), mines: (base.mines ?? []).map(r) };
}

/** Extra defense in percent: it climbs inside each level band, and wardens are tougher. */
export function gymDefensePct(stage: number): number {
  return ((stage - 1) % 5) * 5 + (campaignStage(stage).boss ? 10 : 0);
}

/** The gym's base and the full camp it lends you. */
export function gymSetup(stage: number, campLevel: number, attackPct: Record<Stance, number>, nodeCore = 1): BattleSetup {
  const L = gymLevel(stage);
  return battleSetup({
    layout: gymLayout(stage),
    levels: { node_core: L, generator: L, vault: L, walls: L, turrets: L, raid_camp: L, pulse_beacon: L },
    defensePct: gymDefensePct(stage),
    attackerCampLevel: campLevel,
    attackPct,
    attackerNodeCore: nodeCore,
  });
}

/** The training drill: a small practice base and a few free troops. The same for everyone. */
export function drillSetup(): BattleSetup {
  return battleSetup({
    layout: { walls: [{ x: 2, y: 3 }, { x: 3, y: 2 }], turrets: [{ x: 4, y: 4 }] },
    levels: { node_core: 1, generator: 1, vault: 1, walls: 1, turrets: 1, raid_camp: 1, pulse_beacon: 1 },
    defensePct: 0,
    attackerCampLevel: 1,
    attackPct: { strike: 0, siege: 0, swarm: 0 },
    owned: { strike: 5, siege: 1, swarm: 8 },
  });
}
