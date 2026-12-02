// Glitch hunters: they patrol the Wastes and chase you if you get close. Getting caught costs Core
// (never your safe share) and sends you home. Each zone also has one gold shard on a hunter's route.
// Fixed by the day, the same for everyone. No random rolls.
import { type Point, SHARDS_PER_DAY, ZONE_COUNT, buildWorld, findPath, hashDay, shardSpots } from './world';

export const HUNTERS_PER_ZONE: readonly number[] = [1, 2, 2, 3];
/** A hunter starts chasing within this many tiles (same zone only). */
export const HUNTER_SIGHT = 4;
/** It gives up when you get this far away. */
export const HUNTER_GIVE_UP = 8;
/** Patrol and chase speed (ms per tile). You walk one tile every 150 ms, so you can outrun them on open road. */
export const HUNTER_PATROL_MS = 520;
export const HUNTER_CHASE_MS = 230;
/** Seconds between catches. */
export const HUNTER_COOLDOWN_MS = 20_000;
/** A gold shard pays this many times a normal shard. */
export const GOLD_SHARD_MULT = 4;

const PER_ZONE = SHARDS_PER_DAY / ZONE_COUNT;

/** Index of the gold shard in a zone on this day. */
export function goldShardIndex(day: number, zone: number): number {
  return zone * PER_ZONE + Math.floor(hashDay(day, 700 + zone) * PER_ZONE);
}

export function isGoldShard(day: number, index: number): boolean {
  return goldShardIndex(day, Math.floor(index / PER_ZONE)) === index;
}

/** Core lost when a hunter catches you in this zone. Capped by what is not safe. */
export function hunterPenalty(zone: number, nodeCoreLevel: number): number {
  return 30 * (zone + 1) * Math.max(1, nodeCoreLevel);
}

export interface HunterRoute {
  id: string;
  zone: number;
  /** Ping-pong patrol path (one point means it stands guard). */
  path: Point[];
}

let routeCache: { day: number; routes: HunterRoute[] } | null = null;

/** Today's hunter routes. The first hunter in each zone walks past the gold shard. */
export function hunterRoutes(day: number): HunterRoute[] {
  if (routeCache?.day === day) return routeCache.routes;
  const w = buildWorld();
  const shards = shardSpots(day);
  const routes: HunterRoute[] = [];
  for (let z = 0; z < ZONE_COUNT; z++) {
    const zoneShards = shards.slice(z * PER_ZONE, (z + 1) * PER_ZONE);
    const gold = shards[goldShardIndex(day, z)];
    for (let j = 0; j < (HUNTERS_PER_ZONE[z] ?? 0); j++) {
      const a = j === 0 && gold ? gold : zoneShards[j % zoneShards.length];
      const others = zoneShards.filter((p) => p !== a);
      const b = others[Math.floor(hashDay(day, 800 + z * 7 + j) * others.length)];
      if (!a || !b) continue;
      const leg = findPath(w, a, b, ZONE_COUNT, 400);
      // No path between them: the hunter stands guard on its spot.
      const path = leg && leg.length > 0 ? [a, ...leg] : [a];
      routes.push({ id: `${z}-${j}`, zone: z, path });
    }
  }
  routeCache = { day, routes };
  return routes;
}

/** Where a patrolling hunter stands at a moment (walks its path there and back). */
export function patrolAt(route: HunterRoute, now: number): Point {
  const n = route.path.length;
  if (n === 1) return route.path[0] as Point;
  const cycle = 2 * (n - 1);
  const t = Math.floor(now / HUNTER_PATROL_MS) % cycle;
  return route.path[t < n ? t : cycle - t] as Point;
}
