// Rival crews attack your real base: the same battle you fight when you attack, on your own layout.
// A crew scouts two sides of your base (picked from its plan, never random) and comes in where you are weaker,
// so where you put your Walls and Turrets decides how often you hold.
import { type BattleSetup, type Drop, BATTLE_DT, RING_MAX, RING_MIN, TROOP_KINDS, simulate } from './battle';
import { LAYOUT_CENTER, type Layout, type Side } from './layout';

export const CREW_SIDES: readonly Side[] = ['west', 'south', 'east', 'north'];

export const SIDE_NAMES: Record<Side, string> = { west: 'west', south: 'south', east: 'east', north: 'north' };

/** The edge cell in the middle of a side, and the step along that side. */
function sideCells(side: Side): { mid: { x: number; y: number }; along: { x: number; y: number } } {
  switch (side) {
    case 'west':
      return { mid: { x: RING_MIN, y: LAYOUT_CENTER }, along: { x: 0, y: 1 } };
    case 'east':
      return { mid: { x: RING_MAX, y: LAYOUT_CENTER }, along: { x: 0, y: 1 } };
    case 'north':
      return { mid: { x: LAYOUT_CENTER, y: RING_MIN }, along: { x: 1, y: 0 } };
    case 'south':
      return { mid: { x: LAYOUT_CENTER, y: RING_MAX }, along: { x: 1, y: 0 } };
  }
}

const at = (s: number) => Math.round(s / BATTLE_DT) * BATTLE_DT;

/** A crew's whole attack from one side, in three waves: Rams and Sparks first, then Mites on both flanks, then the rest. */
export function crewWave(setup: BattleSetup, side: Side): Drop[] {
  const { mid, along } = sideCells(side);
  const cell = (k: number) => ({ x: mid.x + along.x * k, y: mid.y + along.y * k });
  const drops: Drop[] = [];
  const push = (kind: Drop['kind'], n: number, c: { x: number; y: number }, t: number) => {
    if (n > 0) drops.push({ kind, n, x: c.x, y: c.y, at: at(t) });
  };
  const a = setup.army;
  const sparkFirst = Math.ceil(a.strike.count / 2);
  const mites = a.swarm.count;
  push('siege', a.siege.count, cell(0), 0);
  push('strike', sparkFirst, cell(0), 1);
  push('swarm', Math.ceil(mites / 2), cell(-2), 3);
  push('swarm', Math.floor(mites / 2), cell(2), 3);
  push('strike', a.strike.count - sparkFirst, cell(1), 5);
  return drops.filter((d) => TROOP_KINDS.includes(d.kind));
}

/** The two sides a crew scouts for this plan (always different). */
export function scoutedSides(pick: number): [Side, Side] {
  const a = pick % 4;
  const b = (a + 1 + ((pick >>> 2) % 3)) % 4;
  return [CREW_SIDES[a] as Side, CREW_SIDES[b] as Side];
}

/**
 * Which side the crew comes from and its drops: of the two sides it scouted, the one fewer turrets cover
 * (then fewer walls). Cheap on purpose: the server runs only one battle per crew raid.
 */
export function crewAttack(setup: BattleSetup, pick: number): { side: Side; drops: Drop[] } {
  const [a, b] = scoutedSides(pick);
  const weight = (side: Side) => sideCover(setup, side) * 100 + sideWalls(setup, side);
  const side = weight(b) < weight(a) ? b : a;
  return { side, drops: crewWave(setup, side) };
}

/** Walls on a side's half of the base. */
function sideWalls(setup: BattleSetup, side: Side): number {
  const c = LAYOUT_CENTER;
  return setup.structures.filter(
    (s) => s.kind === 'wall' && (side === 'west' ? s.x < c : side === 'east' ? s.x > c : side === 'north' ? s.y < c : s.y > c),
  ).length;
}

/** Crew attack strength bonus in percent for a plan (-10 to +14). */
export function crewBonusPct(planBonusPct: number): number {
  return Math.floor((planBonusPct + 10) / 2) - 10;
}

/** How many turrets and Arc Towers can shoot at troops coming in from a side (in range of that side's approach). */
export function sideCover(setup: BattleSetup, side: Side): number {
  const { mid } = sideCells(side);
  const toward = { x: LAYOUT_CENTER, y: LAYOUT_CENTER };
  const path: { x: number; y: number }[] = [];
  for (let i = 0; i <= 4; i++) path.push({ x: mid.x + ((toward.x - mid.x) * i) / 4, y: mid.y + ((toward.y - mid.y) * i) / 4 });
  const r2 = (k: string) => (k === 'tower' ? (setup.tower?.range ?? 0) : setup.turret.range) ** 2;
  return setup.structures.filter((s) => (s.kind === 'turret' || s.kind === 'tower') && path.some((p) => (p.x - s.x) ** 2 + (p.y - s.y) ** 2 <= r2(s.kind))).length;
}

/**
 * Percent of a full camp a crew brings, by level (1 to 8). Tuned so a base with the starting layout,
 * walls and turrets at most one level behind, holds about half the time.
 */
export const CREW_ARMY_PCT: readonly number[] = [55, 55, 55, 85, 85, 80, 70, 85];

export function crewArmyPct(level: number): number {
  return CREW_ARMY_PCT[Math.min(CREW_ARMY_PCT.length, Math.max(1, level)) - 1] ?? 60;
}

/** Crews bring more troops against Arc Towers and mines, so new defenses help without making you untouchable. */
export function crewExtraPct(layout?: Layout): number {
  return CREW_PER_TOWER * (layout?.towers?.length ?? 0) + CREW_PER_MINE * (layout?.mines?.length ?? 0);
}
export const CREW_PER_TOWER = 45;
export const CREW_PER_MINE = 10;

/** The troops a crew brings at a level: part of a full camp, so a well-built base can hold. */
export function crewTroops(full: BattleSetup['army'], level: number, layout?: Layout): Record<'strike' | 'siege' | 'swarm', number> {
  const pct = crewArmyPct(level) + crewExtraPct(layout);
  return {
    strike: Math.max(1, Math.round((full.strike.count * pct) / 100)),
    siege: Math.max(0, Math.round((full.siege.count * pct) / 100)),
    swarm: Math.max(1, Math.round((full.swarm.count * pct) / 100)),
  };
}

export interface SideTest {
  side: Side;
  stars: number;
  destruction: number;
}

/** A crew tries every side of your base. Results per side, and the drops of its best side (your weakest). */
export function crewTest(setup: BattleSetup): { sides: SideTest[]; worst: Side; drops: Drop[] } {
  const sides: SideTest[] = [];
  let worst: { side: Side; drops: Drop[]; score: number } | null = null;
  for (const side of CREW_SIDES) {
    const drops = crewWave(setup, side);
    const r = simulate(setup, drops);
    sides.push({ side, stars: r.stars, destruction: r.destruction });
    const score = r.stars * 1000 + r.destruction;
    if (!worst || score > worst.score) worst = { side, drops, score };
  }
  return { sides, worst: worst!.side, drops: worst!.drops };
}
