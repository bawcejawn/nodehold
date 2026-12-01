// Signal caches (v2 Phase 2): a few pickups near your home each day, so scout
// moves earn something even when no raid target is close. Placement is a fixed
// hash of the player and the UTC day: no luck, no purchase, same all day.

import { SECTOR_SIZE } from './rules';

export const CACHES_PER_DAY = 3;
export const CACHE_MIN_DIST = 2;
export const CACHE_MAX_DIST = 5;
export const CACHE_REWARD_PULSE = 1;

export function cacheRewardCore(nodeCoreLevel: number): number {
  return 30 * nodeCoreLevel;
}

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Today's cache tiles for one player: 2 to 5 steps from home, inside the sector, never on home or a blocked tile. */
export function cacheTiles(
  playerId: string,
  day: number,
  home: { x: number; y: number },
  blocked: ReadonlySet<string> = new Set(),
): { x: number; y: number }[] {
  const candidates: { x: number; y: number }[] = [];
  for (let dx = -CACHE_MAX_DIST; dx <= CACHE_MAX_DIST; dx++)
    for (let dy = -CACHE_MAX_DIST; dy <= CACHE_MAX_DIST; dy++) {
      const d = Math.abs(dx) + Math.abs(dy);
      const x = home.x + dx;
      const y = home.y + dy;
      if (d < CACHE_MIN_DIST || d > CACHE_MAX_DIST) continue;
      if (x < 0 || y < 0 || x >= SECTOR_SIZE || y >= SECTOR_SIZE) continue;
      if (blocked.has(`${x},${y}`)) continue;
      candidates.push({ x, y });
    }
  const out: { x: number; y: number }[] = [];
  let seed = fnv(`${playerId}:${day}`);
  while (out.length < CACHES_PER_DAY && candidates.length > 0) {
    seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    const i = seed % candidates.length;
    out.push(candidates.splice(i, 1)[0] as { x: number; y: number });
  }
  return out;
}
