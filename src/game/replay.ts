// A watchable battle script for a raid the server already resolved.
// The winner always comes from resolveRaid; this only decides how the fight looks.
// Same inputs give the same script on every device. No Math.random.
import type { Stance } from './combat';

export type ReplayUnitKind = 'dart' | 'ram' | 'mite';

export interface ReplayUnit {
  id: number;
  kind: ReplayUnitKind;
  /** Lane angle in radians around the base (attackers come from the left). */
  angle: number;
  spawnAt: number;
  /** Battlefield units per ms. */
  speed: number;
  /** When a turret shot destroys it, or null if it survives. */
  diesAt: number | null;
}

export interface ReplayWall {
  id: number;
  a0: number;
  a1: number;
  /** When it breaks, or null if it holds. */
  breaksAt: number | null;
  /** True when attackers reach it (it flashes as it takes hits). */
  hit: boolean;
}

export interface ReplayShot {
  at: number;
  turret: number;
  unit: number;
}

export interface ReplayScript {
  units: ReplayUnit[];
  walls: ReplayWall[];
  turrets: { id: number; angle: number }[];
  shots: ReplayShot[];
  coreFallsAt: number | null;
  duration: number;
  stars: number;
}

export const FIELD = { spawn: 175, wall: 62, turret: 42, core: 16 } as const;

const UNIT_KIND: Record<Stance, ReplayUnitKind> = { strike: 'dart', siege: 'ram', swarm: 'mite' };
const UNIT_COUNT: Record<Stance, number> = { strike: 6, siege: 3, swarm: 12 };
const UNIT_SPEED: Record<Stance, number> = { strike: 0.075, siege: 0.04, swarm: 0.06 };

/** Raid stars: 0 for a loss, 1 for a win, 2 at 20% over their defense, 3 at 50% over. */
export function raidStars(attack: number, defense: number, breached: boolean): number {
  if (!breached) return 0;
  if (attack * 100 >= defense * 150) return 3;
  if (attack * 100 >= defense * 120) return 2;
  return 1;
}

/** Small deterministic generator seeded from a string. */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Which wall segment faces a lane angle. */
export function wallIndex(angle: number, segs: number): number {
  const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.min(segs - 1, Math.floor((a / (Math.PI * 2)) * segs));
}

/** Arrival time at the wall for a unit. */
export function wallArrival(u: ReplayUnit): number {
  return u.spawnAt + (FIELD.spawn - FIELD.wall) / u.speed;
}

/** Where attackers come from on a top-down base: Strike from the west, Siege from the south, Swarm from every side. */
export const BASE_LANES: Record<Stance, { center: number; spread: number }> = {
  strike: { center: Math.PI, spread: 0.9 },
  siege: { center: Math.PI / 2, spread: 0.9 },
  swarm: { center: Math.PI, spread: Math.PI * 2 * (11 / 12) },
};

export function buildReplay(input: {
  attack: number;
  defense: number;
  stance: Stance;
  breached: boolean;
  seed: string;
  /** Lane centre and spread in radians. Default: from the left, 1.1 wide. */
  lane?: { center: number; spread: number };
}): ReplayScript {
  const { attack, defense, stance, breached } = input;
  const rand = rng(`${input.seed}|${attack}|${defense}|${stance}`);
  const segs = Math.max(6, Math.min(12, Math.round(defense / 500)));
  const turretCount = Math.max(2, Math.min(6, Math.round(defense / 1200)));
  const count = UNIT_COUNT[stance];
  const ratio = attack / Math.max(1, defense);

  const units: ReplayUnit[] = [];
  for (let i = 0; i < count; i++) {
    const spread = count === 1 ? 0 : i / (count - 1) - 0.5;
    units.push({
      id: i,
      kind: UNIT_KIND[stance],
      angle: (input.lane?.center ?? Math.PI) + spread * (input.lane?.spread ?? 1.1) + (rand() - 0.5) * 0.12,
      spawnAt: Math.round(i * (stance === 'swarm' ? 90 : 160) + rand() * 80),
      speed: UNIT_SPEED[stance] * (0.92 + rand() * 0.16),
      diesAt: null,
    });
  }

  const turrets = Array.from({ length: turretCount }, (_, i) => ({ id: i, angle: (i / turretCount) * Math.PI * 2 + Math.PI / turretCount }));
  const walls: ReplayWall[] = Array.from({ length: segs }, (_, i) => ({
    id: i,
    a0: (i / segs) * Math.PI * 2 + 0.06,
    a1: ((i + 1) / segs) * Math.PI * 2 - 0.06,
    breaksAt: null,
    hit: false,
  }));

  // How many attackers the turrets take down. A win keeps at least one alive;
  // a loss loses them all. A closer fight costs more units.
  const survivors = breached ? Math.max(1, Math.min(count, Math.round(count * Math.min(1, 0.25 + (ratio - 1) * 1.5)))) : 0;
  const kills = count - survivors;

  // Kill order: units that arrive first are shot first, while still on the field.
  const byArrival = [...units].sort((a, b) => wallArrival(a) - wallArrival(b));
  const shots: ReplayShot[] = [];
  const nearestTurret = (angle: number) => {
    let best = 0;
    let bestD = Infinity;
    for (const t of turrets) {
      const d = Math.abs(Math.atan2(Math.sin(angle - t.angle), Math.cos(angle - t.angle)));
      if (d < bestD) {
        bestD = d;
        best = t.id;
      }
    }
    return best;
  };
  // On a win the doomed units are the slowest ones; on a loss, everyone.
  const doomed = breached ? byArrival.slice(byArrival.length - kills) : byArrival;
  doomed.forEach((u, i) => {
    const arrive = wallArrival(u);
    // Losses: some reach the wall and take a few seconds of fire there.
    const at = breached ? Math.round(arrive - 500 + (i % 3) * 150) : Math.round(arrive + 300 + i * (ratio > 0.8 ? 260 : 120));
    u.diesAt = Math.max(u.spawnAt + 400, at);
    shots.push({ at: u.diesAt - 220, turret: nearestTurret(u.angle), unit: u.id });
  });
  // A few warning shots that miss, for rhythm.
  for (const u of units.filter((x) => x.diesAt === null || x.diesAt > x.spawnAt + 900)) {
    shots.push({ at: u.spawnAt + 600, turret: nearestTurret(u.angle), unit: u.id });
  }
  shots.sort((a, b) => a.at - b.at);

  // Walls the attackers reach take hits; on a breach the ones facing them break.
  const wallFor = (angle: number) => wallIndex(angle, segs);
  const wallAt = (angle: number): ReplayWall => walls[wallFor(angle)] as ReplayWall;
  for (const u of units) {
    if (u.diesAt === null || u.diesAt > wallArrival(u)) wallAt(u.angle).hit = true;
  }
  let coreFallsAt: number | null = null;
  let end = Math.max(...units.map((u) => u.diesAt ?? 0));
  if (breached) {
    for (const u of units.filter((x) => x.diesAt === null)) {
      const w = wallAt(u.angle);
      const breakAt = Math.round(wallArrival(u) + (stance === 'siege' ? 350 : 650));
      w.breaksAt = w.breaksAt === null ? breakAt : Math.min(w.breaksAt, breakAt);
    }
    const lastIn = Math.max(
      ...units
        .filter((x) => x.diesAt === null)
        .map((u) => (wallAt(u.angle).breaksAt ?? 0) + (FIELD.wall - FIELD.core) / u.speed),
    );
    coreFallsAt = Math.round(lastIn + 150);
    end = Math.max(end, coreFallsAt);
  }

  return { units, walls, turrets, shots, coreFallsAt, duration: Math.round(end + 700), stars: raidStars(attack, defense, breached) };
}

/** Distance from the base centre for a unit at time t, or null when it is not on the field. */
export function unitDistance(s: ReplayScript, u: ReplayUnit, t: number): number | null {
  if (t < u.spawnAt) return null;
  const travelled = (t - u.spawnAt) * u.speed;
  const atWall = FIELD.spawn - travelled;
  if (atWall > FIELD.wall + 6) return atWall;
  const w = s.walls[wallIndex(u.angle, s.walls.length)];
  if (!w || w.breaksAt === null || t < w.breaksAt) return FIELD.wall + 6;
  return Math.max(FIELD.core + 4, FIELD.wall + 6 - (t - w.breaksAt) * u.speed);
}
