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
}

export type Side = 'west' | 'south' | 'east' | 'north';

/** Strike comes from the west, Siege from the south, Swarm from every side. */
export const STANCE_SIDES: Record<Stance, Side[]> = {
  strike: ['west'],
  siege: ['south'],
  swarm: ['west', 'south', 'east', 'north'],
};

export function maxPieces(wallsLevel: number, turretsLevel: number): { walls: number; turrets: number } {
  return { walls: 2 * wallsLevel, turrets: turretsLevel };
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
export function checkLayout(layout: Layout, wallsLevel: number, turretsLevel: number): string | null {
  const max = maxPieces(wallsLevel, turretsLevel);
  if (layout.walls.length > max.walls) return `You can place up to ${max.walls} wall pieces.`;
  if (layout.turrets.length > max.turrets) return `You can place up to ${max.turrets} turrets.`;
  const seen = new Set<string>();
  for (const c of [...layout.walls, ...layout.turrets]) {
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

/** A fair, balanced layout that every base starts with. */
export function defaultLayout(wallsLevel: number, turretsLevel: number): Layout {
  const max = maxPieces(wallsLevel, turretsLevel);
  return { walls: RING.slice(0, max.walls), turrets: TURRET_SPOTS.slice(0, max.turrets) };
}

/** Parse a stored layout; anything broken falls back to the default. */
export function parseLayout(raw: string | null, wallsLevel: number, turretsLevel: number): Layout {
  if (raw) {
    try {
      const v = JSON.parse(raw) as Layout;
      if (Array.isArray(v.walls) && Array.isArray(v.turrets) && checkLayout(v, wallsLevel, turretsLevel) === null) return v;
    } catch {
      /* fall through */
    }
  }
  return defaultLayout(wallsLevel, turretsLevel);
}
