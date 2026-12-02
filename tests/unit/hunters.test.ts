import { describe, expect, it } from 'vitest';
import { HUNTERS_PER_ZONE, SHARDS_PER_DAY, ZONE_COUNT, goldShardIndex, hunterPenalty, hunterRoutes, isGoldShard, patrolAt, walkable, buildWorld, zoneOf } from '../../src/game';

describe('glitch hunters', () => {
  it('one gold shard per zone each day', () => {
    for (let d = 20000; d < 20030; d++) {
      const golds = Array.from({ length: SHARDS_PER_DAY }, (_, i) => i).filter((i) => isGoldShard(d, i));
      expect(golds).toHaveLength(ZONE_COUNT);
      for (let z = 0; z < ZONE_COUNT; z++) expect(golds).toContain(goldShardIndex(d, z));
    }
  });

  it('routes stay on walkable tiles inside their zone', () => {
    const w = buildWorld();
    const routes = hunterRoutes(20789);
    expect(routes).toHaveLength(HUNTERS_PER_ZONE.reduce((a, b) => a + b, 0));
    for (const r of routes) for (const p of r.path) {
      expect(walkable(w, p.x, p.y, ZONE_COUNT)).toBe(true);
      expect(zoneOf(p.y)).toBe(r.zone);
    }
  });

  it('patrols there and back along the path', () => {
    const r = { id: 't', zone: 0, path: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }] };
    const seq = [0, 1, 2, 3, 4].map((i) => patrolAt(r, i * 520 + 1).x);
    expect(seq).toEqual([1, 2, 3, 2, 1]);
    expect(patrolAt({ ...r, path: [{ x: 5, y: 5 }] }, 99999)).toEqual({ x: 5, y: 5 });
  });

  it('deeper zones cost more', () => {
    expect(hunterPenalty(0, 2)).toBe(60);
    expect(hunterPenalty(3, 2)).toBeGreaterThan(hunterPenalty(1, 2));
  });
});
