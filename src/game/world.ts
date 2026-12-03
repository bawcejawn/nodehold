// The Wastes overworld: a fixed top-down tile world with a winding road,
// four zones, a node gym for every campaign stage, gates and daily data shards.
// Everyone gets the same map. Shards move every day. No Math.random.
import { CAMPAIGN_STAGES } from './campaign';

export const WORLD_W = 30;
export const ZONE_H = 20;
export const ZONE_COUNT = 4;
export const WORLD_H = ZONE_H * ZONE_COUNT;
export const SHARDS_PER_DAY = 12;

export type Tile = 'ground' | 'fiber' | 'road' | 'pylon' | 'pool' | 'wall' | 'gate' | 'gym' | 'home' | 'plot';
/** Base plots per zone: where other players' bases and outposts stand in the Wastes. */
export const PLOTS_PER_ZONE = 9;

export interface Point {
  x: number;
  y: number;
}

export interface WorldMap {
  tiles: Tile[];
  /** Gym position by stage (index 0 = stage 1). */
  gyms: Point[];
  /** Gate position between zone z and z + 1 (index z). Opens when stage 10(z+1) has a star. */
  gates: Point[];
  /** Base plots in road order, zone by zone. Other nodes' bases stand here. */
  plots: Point[];
  home: Point;
  start: Point;
}

const SOLID: ReadonlySet<Tile> = new Set<Tile>(['pylon', 'pool', 'wall', 'gym', 'home', 'plot']);

export function tileAt(w: WorldMap, x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return 'wall';
  return w.tiles[y * WORLD_W + x] as Tile;
}

/** Zone index (0 = the starting zone at the bottom) for a row. */
export function zoneOf(y: number): number {
  return Math.max(0, Math.min(ZONE_COUNT - 1, ZONE_COUNT - 1 - Math.floor(y / ZONE_H)));
}

function noise(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 7, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashDay(day: number, i: number): number {
  return noise(day % 100000, i, 991);
}

/** Absolute row of a road row inside zone z (lr counts up from the zone's bottom). */
function rowOf(z: number, lr: number): number {
  return WORLD_H - z * ZONE_H - 1 - lr;
}

let cached: WorldMap | null = null;

export function buildWorld(): WorldMap {
  if (cached) return cached;
  const tiles: Tile[] = new Array(WORLD_W * WORLD_H).fill('ground');
  const set = (x: number, y: number, t: Tile) => {
    tiles[y * WORLD_W + x] = t;
  };
  const get = (x: number, y: number) => tiles[y * WORLD_W + x] as Tile;

  // The road, as one ordered path from home to the top.
  const path: Point[] = [];
  const zonePathStart: number[] = [];
  const gates: Point[] = [];
  const L = 3;
  const R = WORLD_W - 4;
  const rows = [2, 7, 12, 17];
  for (let z = 0; z < ZONE_COUNT; z++) {
    zonePathStart.push(path.length);
    rows.forEach((lr, k) => {
      const y = rowOf(z, lr);
      const leftToRight = k % 2 === 0;
      for (let i = 0; i <= R - L; i++) path.push({ x: leftToRight ? L + i : R - i, y });
      if (k < rows.length - 1) {
        const x = leftToRight ? R : L;
        for (let yy = y - 1; yy > rowOf(z, rows[k + 1] as number); yy--) path.push({ x, y: yy });
      }
    });
    if (z < ZONE_COUNT - 1) {
      // Up through the zone wall to the next zone's first road row.
      const top = rowOf(z, 17);
      const next = rowOf(z + 1, 2);
      for (let yy = top - 1; yy > next; yy--) {
        path.push({ x: L, y: yy });
        if (yy === rowOf(z, ZONE_H - 1)) gates.push({ x: L, y: yy });
      }
    }
  }
  zonePathStart.push(path.length);

  // Terrain: fiber patches, pylons and coolant pools, then zone walls and edges.
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      if (noise(x >> 1, y >> 1, 3) < 0.28) set(x, y, 'fiber');
      const n = noise(x, y, 11);
      if (n < 0.07) set(x, y, 'pylon');
      else if (noise(x >> 2, y >> 2, 23) < 0.12 && noise(x, y, 29) < 0.75) set(x, y, 'pool');
    }
  }
  for (let z = 0; z < ZONE_COUNT - 1; z++) {
    const y = rowOf(z, ZONE_H - 1);
    for (let x = 0; x < WORLD_W; x++) set(x, y, 'wall');
  }
  for (let y = 0; y < WORLD_H; y++) {
    set(0, y, 'wall');
    set(WORLD_W - 1, y, 'wall');
  }
  for (let x = 0; x < WORLD_W; x++) {
    set(x, 0, 'wall');
    set(x, WORLD_H - 1, 'wall');
  }
  for (const p of path) set(p.x, p.y, 'road');
  for (const g of gates) set(g.x, g.y, 'gate');

  // Gyms beside the road: nine spread through each zone and the zone's warden near its end.
  const onPath = new Set(path.map((p) => `${p.x},${p.y}`));
  const gyms: Point[] = [];
  for (let z = 0; z < ZONE_COUNT; z++) {
    const from = zonePathStart[z] as number;
    const to = (zonePathStart[z + 1] as number) - (z < ZONE_COUNT - 1 ? ZONE_H - 17 : 0);
    const len = to - from;
    const picks: number[] = [];
    for (let k = 0; k < 9; k++) picks.push(from + 6 + Math.round(((k + 0.5) * (len - 14)) / 9));
    picks.push(to - 3);
    for (const idx of picks) {
      const p = path[idx] as Point;
      const options: Point[] = [
        { x: p.x, y: p.y - 1 },
        { x: p.x, y: p.y + 1 },
        { x: p.x + 1, y: p.y },
        { x: p.x - 1, y: p.y },
      ];
      const spot =
        options.find((o) => !onPath.has(`${o.x},${o.y}`) && get(o.x, o.y) !== 'wall' && !gyms.some((g) => Math.abs(g.x - o.x) + Math.abs(g.y - o.y) < 2)) ??
        (options[0] as Point);
      gyms.push(spot);
    }
  }
  // Clear space around gyms so each has an open tile on the road side.
  for (const g of gyms) set(g.x, g.y, 'gym');

  // Base plots beside the road, halfway between gyms.
  const plots: Point[] = [];
  const near = (a: Point, list: Point[], d: number) => list.some((g) => Math.abs(g.x - a.x) + Math.abs(g.y - a.y) < d);
  for (let z = 0; z < ZONE_COUNT; z++) {
    const from = zonePathStart[z] as number;
    const to = (zonePathStart[z + 1] as number) - (z < ZONE_COUNT - 1 ? ZONE_H - 17 : 0);
    const len = to - from;
    for (let k = 0; k < PLOTS_PER_ZONE; k++) {
      const base = from + 6 + Math.round(((k + 1) * (len - 14)) / 9);
      let spot: Point | null = null;
      for (let off = 0; off < 6 && !spot; off++) {
        for (const idx of [base + off, base - off]) {
          const p = path[idx];
          if (!p || idx < from || idx >= to) continue;
          for (const o of [
            { x: p.x, y: p.y + 1 },
            { x: p.x, y: p.y - 1 },
            { x: p.x + 1, y: p.y },
            { x: p.x - 1, y: p.y },
          ]) {
            if (onPath.has(`${o.x},${o.y}`) || o.x < 1 || o.x > WORLD_W - 2 || zoneOf(o.y) !== z) continue;
            const t = get(o.x, o.y);
            if (t === 'wall' || t === 'gate' || t === 'gym') continue;
            if (near(o, gyms, 2) || near(o, plots, 3)) continue;
            spot = o;
            break;
          }
          if (spot) break;
        }
      }
      if (spot) {
        plots.push(spot);
        set(spot.x, spot.y, 'plot');
      }
    }
  }

  const start = path[0] as Point;
  const home = { x: start.x - 1, y: start.y };
  // (Plots never sit on the home tile: home is left of the first road tile, off the plot search.)
  set(home.x, home.y, 'home');
  // Keep the tiles around home open.
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const t = get(home.x + dx, home.y + dy);
    if (t === 'pylon' || t === 'pool') set(home.x + dx, home.y + dy, 'ground');
  }

  cached = { tiles, gyms, gates, plots, home, start };
  return cached;
}

/** Can the scout stand here? Gates count as open only when their warden is beaten. */
export function walkable(w: WorldMap, x: number, y: number, openGates: number): boolean {
  const t = tileAt(w, x, y);
  if (t === 'gate') return w.gates.findIndex((g) => g.x === x && g.y === y) < openGates;
  return !SOLID.has(t);
}

/** Number of gates that are open: one per zone warden beaten, in order. */
export function openGateCount(starsByStage: ReadonlyMap<number, number>): number {
  let n = 0;
  for (let z = 0; z < ZONE_COUNT - 1; z++) {
    if ((starsByStage.get((z + 1) * 10) ?? 0) > 0) n++;
    else break;
  }
  return n;
}

/** Shortest walk from a to b over open tiles (4 directions), or null. Ends next to b when b is solid. */
export function findPath(w: WorldMap, a: Point, b: Point, openGates: number, maxSteps = 400): Point[] | null {
  const goalSolid = !walkable(w, b.x, b.y, openGates);
  const isGoal = (x: number, y: number) => (goalSolid ? Math.abs(x - b.x) + Math.abs(y - b.y) === 1 : x === b.x && y === b.y);
  if (isGoal(a.x, a.y)) return [];
  const prev = new Map<number, number>();
  const key = (x: number, y: number) => y * WORLD_W + x;
  const startKey = key(a.x, a.y);
  prev.set(startKey, -1);
  let frontier = [startKey];
  for (let step = 0; step < maxSteps && frontier.length > 0; step++) {
    const next: number[] = [];
    for (const k of frontier) {
      const x = k % WORLD_W;
      const y = Math.floor(k / WORLD_W);
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const nk = key(nx, ny);
        if (prev.has(nk) || !walkable(w, nx, ny, openGates)) continue;
        prev.set(nk, k);
        if (isGoal(nx, ny)) {
          const out: Point[] = [];
          let c = nk;
          while (c !== startKey) {
            out.push({ x: c % WORLD_W, y: Math.floor(c / WORLD_W) });
            c = prev.get(c) as number;
          }
          return out.reverse();
        }
        next.push(nk);
      }
    }
    frontier = next;
  }
  return null;
}

let reachCache: Point[] | null = null;
/** Open off-road tiles reachable from the start with every gate open (shard candidates). */
export function shardCandidates(w: WorldMap): Point[] {
  if (reachCache) return reachCache;
  const seen = new Set<number>();
  const out: Point[] = [];
  let frontier = [w.start];
  seen.add(w.start.y * WORLD_W + w.start.x);
  while (frontier.length) {
    const next: Point[] = [];
    for (const p of frontier) {
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        const q = { x: p.x + dx, y: p.y + dy };
        const k = q.y * WORLD_W + q.x;
        if (seen.has(k) || !walkable(w, q.x, q.y, ZONE_COUNT)) continue;
        seen.add(k);
        next.push(q);
        const t = tileAt(w, q.x, q.y);
        if (t === 'ground' || t === 'fiber') out.push(q);
      }
    }
    frontier = next;
  }
  // Away from the road, so finding them takes a little exploring.
  reachCache = out.filter((p) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (tileAt(w, p.x + dx, p.y + dy) === 'road') return false;
    return true;
  });
  return reachCache;
}

/** Today's data shards: three per zone, the same for everyone on a UTC day. */
export function shardSpots(day: number): Point[] {
  const w = buildWorld();
  const cands = shardCandidates(w);
  const out: Point[] = [];
  for (let z = 0; z < ZONE_COUNT; z++) {
    const inZone = cands.filter((p) => zoneOf(p.y) === z);
    const used = new Set<number>();
    for (let i = 0; i < SHARDS_PER_DAY / ZONE_COUNT && inZone.length > used.size; i++) {
      let idx = Math.floor(hashDay(day, z * 31 + i) * inZone.length);
      while (used.has(idx)) idx = (idx + 1) % inZone.length;
      used.add(idx);
      out.push(inZone[idx] as Point);
    }
  }
  return out;
}

/** Core for one shard: 25 per Node Core level. */
export function shardRewardCore(nodeCoreLevel: number): number {
  return 15 * nodeCoreLevel;
}

export function gymStageAt(w: WorldMap, x: number, y: number): number | null {
  const i = w.gyms.findIndex((g) => g.x === x && g.y === y);
  return i < 0 || i >= CAMPAIGN_STAGES ? null : i + 1;
}

/** Today's stray units: one per zone, never on a shard tile. */
export function straySpots(day: number): Point[] {
  const w = buildWorld();
  const cands = shardCandidates(w);
  const shards = new Set(shardSpots(day).map((p) => `${p.x},${p.y}`));
  const out: Point[] = [];
  for (let z = 0; z < ZONE_COUNT; z++) {
    const inZone = cands.filter((p) => zoneOf(p.y) === z && !shards.has(`${p.x},${p.y}`));
    if (inZone.length === 0) continue;
    out.push(inZone[Math.floor(hashDay(day, 500 + z) * inZone.length)] as Point);
  }
  return out;
}

/** Which plot each nearby node stands on in your Wastes: the closest nodes in your sector go nearest home. */
export function placeBases<T extends { id: string; x: number; y: number }>(me: { x: number; y: number }, others: readonly T[]): { base: T; plot: number }[] {
  const plots = buildWorld().plots.length;
  return [...others]
    .sort((a, b) => Math.abs(a.x - me.x) + Math.abs(a.y - me.y) - (Math.abs(b.x - me.x) + Math.abs(b.y - me.y)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, plots)
    .map((base, plot) => ({ base, plot }));
}

/** Zone a plot is in (a base behind a closed gate cannot be reached yet). */
export function plotZone(plot: number): number {
  const p = buildWorld().plots[plot];
  return p ? zoneOf(p.y) : ZONE_COUNT;
}

/** The scout walks one tile every 150 ms. */
export const WALK_MS_PER_TILE = 150;

/**
 * Fewest milliseconds a walk from `a` to `b` could take, with generous slack for network jitter:
 * half the straight-line walking time, minus one second. Pickups faster than this are refused.
 */
export function minWalkMs(a: Point, b: Point): number {
  const tiles = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  return Math.max(0, (tiles * WALK_MS_PER_TILE) / 2 - 1000);
}
