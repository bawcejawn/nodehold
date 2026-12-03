// Base layout: place your Walls and Turrets on a 7x7 grid around the core.
// Each stance attacks from its own side, so where you build changes your defense.
import type { Stance } from './combat';

export const LAYOUT_SIZE = 7;
export const LAYOUT_CENTER = 3;
/** Most a layout can add to defense against one stance, in percent. */
export const LAYOUT_MAX_PCT = 15;

export interface Cell {
  x: number;
  y: number;
}

export interface Layout {
  walls: Cell[];
  turrets: Cell[];
  /** Arc Towers: unlock at Node Core 4. Each blast hits a whole group of troops. */
  towers?: Cell[];
  /** Mines: unlock at Node Core 5. Hidden from attackers, each goes off once. */
  mines?: Cell[];
}

export interface PieceMax {
  walls: number;
  turrets: number;
  towers: number;
  mines: number;
}

/** Node Core level where each new defense first unlocks. */
export const TOWER_UNLOCK = 4;
export const MINE_UNLOCK = 5;
export function towerCount(nodeCore: number): number {
  return nodeCore >= 7 ? 2 : nodeCore >= TOWER_UNLOCK ? 1 : 0;
}
export function mineCount(nodeCore: number): number {
  return nodeCore >= 8 ? 4 : nodeCore >= MINE_UNLOCK ? 2 : 0;
}

export type Side = 'west' | 'south' | 'east' | 'north';

/** Strike comes from the west, Siege from the south, Swarm from every side. */
export const STANCE_SIDES: Record<Stance, Side[]> = {
  strike: ['west'],
  siege: ['south'],
  swarm: ['west', 'south', 'east', 'north'],
};

export function maxPieces(wallsLevel: number, turretsLevel: number, nodeCore = 1): PieceMax {
  return { walls: 2 * wallsLevel, turrets: turretsLevel, towers: towerCount(nodeCore), mines: mineCount(nodeCore) };
}

function inCorridor(side: Side, c: Cell): boolean {
  switch (side) {
    case 'west':
      return c.x <= 2 && c.y >= 2 && c.y <= 4;
    case 'east':
      return c.x >= 4 && c.y >= 2 && c.y <= 4;
    case 'north':
      return c.y <= 2 && c.x >= 2 && c.x <= 4;
    case 'south':
      return c.y >= 4 && c.x >= 2 && c.x <= 4;
  }
}

/** A turret covers a corridor when it is in it or right next to it (diagonals count). */
function covers(side: Side, t: Cell): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inCorridor(side, { x: t.x + dx, y: t.y + dy })) return true;
  return false;
}

export function sideScore(layout: Layout, side: Side): number {
  const walls = layout.walls.filter((w) => inCorridor(side, w)).length;
  const turrets = layout.turrets.filter((t) => covers(side, t)).length;
  return Math.min(LAYOUT_MAX_PCT, walls * 2 + turrets * 2);
}

/** Extra defense in percent against each stance. */
export function layoutBonus(layout: Layout): Record<Stance, number> {
  const out = { strike: 0, siege: 0, swarm: 0 } as Record<Stance, number>;
  for (const s of ['strike', 'siege', 'swarm'] as const) {
    const sides = STANCE_SIDES[s];
    out[s] = Math.floor(sides.reduce((sum, side) => sum + sideScore(layout, side), 0) / sides.length);
  }
  return out;
}

const key = (c: Cell) => `${c.x},${c.y}`;

/** Null when the layout is fine, otherwise the reason it is not. */
export function checkLayout(layout: Layout, wallsLevel: number, turretsLevel: number, nodeCore = 1): string | null {
  const max = maxPieces(wallsLevel, turretsLevel, nodeCore);
  const towers = layout.towers ?? [];
  const mines = layout.mines ?? [];
  if (!Array.isArray(towers) || !Array.isArray(mines)) return 'Bad layout.';
  if (layout.walls.length > max.walls) return `You can place up to ${max.walls} wall pieces.`;
  if (layout.turrets.length > max.turrets) return `You can place up to ${max.turrets} turrets.`;
  if (towers.length > max.towers) return max.towers ? `You can place up to ${max.towers} Arc Towers.` : `Arc Towers unlock at Node Core ${TOWER_UNLOCK}.`;
  if (mines.length > max.mines) return max.mines ? `You can place up to ${max.mines} mines.` : `Mines unlock at Node Core ${MINE_UNLOCK}.`;
  const seen = new Set<string>();
  for (const c of [...layout.walls, ...layout.turrets, ...towers, ...mines]) {
    if (!c || typeof c !== 'object') return 'A piece is off the grid.';
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y) || c.x < 0 || c.y < 0 || c.x >= LAYOUT_SIZE || c.y >= LAYOUT_SIZE) {
      return 'A piece is off the grid.';
    }
    if (c.x === LAYOUT_CENTER && c.y === LAYOUT_CENTER) return 'The core tile must stay clear.';
    if (seen.has(key(c))) return 'Two pieces cannot share a tile.';
    seen.add(key(c));
  }
  return null;
}

/** Ring order used to place pieces when you have not arranged them yourself. */
const RING: Cell[] = [
  { x: 2, y: 3 },
  { x: 3, y: 4 },
  { x: 4, y: 3 },
  { x: 3, y: 2 },
  { x: 1, y: 3 },
  { x: 3, y: 5 },
  { x: 5, y: 3 },
  { x: 3, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 4 },
  { x: 2, y: 4 },
  { x: 4, y: 2 },
  { x: 1, y: 2 },
  { x: 2, y: 5 },
  { x: 5, y: 4 },
  { x: 4, y: 1 },
];
const TURRET_SPOTS: Cell[] = [
  { x: 1, y: 1 },
  { x: 5, y: 5 },
  { x: 5, y: 1 },
  { x: 1, y: 5 },
  { x: 0, y: 3 },
  { x: 3, y: 6 },
  { x: 6, y: 3 },
  { x: 3, y: 0 },
];

/** Arc Towers sit just behind the inner ring, one per corner lane. */
const TOWER_SPOTS: Cell[] = [
  { x: 2, y: 1 },
  { x: 4, y: 5 },
  { x: 1, y: 4 },
  { x: 5, y: 2 },
];
/** Mines wait in the outer lanes where troops walk in. */
const MINE_SPOTS: Cell[] = [
  { x: 0, y: 2 },
  { x: 6, y: 4 },
  { x: 2, y: 6 },
  { x: 4, y: 0 },
  { x: 0, y: 4 },
  { x: 6, y: 2 },
];

/** Place the new defenses you have not placed yet on free tiles, so an unlock is never wasted. */
function fillNew(layout: Layout, max: PieceMax): Layout {
  const taken = new Set<string>([`${LAYOUT_CENTER},${LAYOUT_CENTER}`, ...layout.walls.map(key), ...layout.turrets.map(key)]);
  const grid: Cell[] = [];
  for (let y = 0; y < LAYOUT_SIZE; y++) for (let x = 0; x < LAYOUT_SIZE; x++) grid.push({ x, y });
  const fill = (have: Cell[] | undefined, n: number, spots: Cell[]): Cell[] => {
    const out = (have ?? []).slice(0, n);
    for (const c of out) taken.add(key(c));
    for (const c of [...spots, ...grid]) {
      if (out.length >= n) break;
      if (taken.has(key(c))) continue;
      taken.add(key(c));
      out.push(c);
    }
    return out;
  };
  const towers = fill(layout.towers, max.towers, TOWER_SPOTS);
  const mines = fill(layout.mines, max.mines, MINE_SPOTS);
  return { walls: layout.walls, turrets: layout.turrets, towers, mines };
}

/** A fair, balanced layout that every base starts with. */
export function defaultLayout(wallsLevel: number, turretsLevel: number, nodeCore = 1): Layout {
  const max = maxPieces(wallsLevel, turretsLevel, nodeCore);
  return fillNew({ walls: RING.slice(0, max.walls), turrets: TURRET_SPOTS.slice(0, max.turrets) }, max);
}

/** Parse a stored layout; anything broken falls back to the default. Newly unlocked defenses are placed for you. */
export function parseLayout(raw: string | null, wallsLevel: number, turretsLevel: number, nodeCore = 1): Layout {
  if (raw) {
    try {
      const v = JSON.parse(raw) as Layout;
      if (v && Array.isArray(v.walls) && Array.isArray(v.turrets) && checkLayout(v, wallsLevel, turretsLevel, nodeCore) === null) {
        return fillNew(v, maxPieces(wallsLevel, turretsLevel, nodeCore));
      }
    } catch {
      /* fall through */
    }
  }
  return defaultLayout(wallsLevel, turretsLevel, nodeCore);
}
