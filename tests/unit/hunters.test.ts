import { describe, expect, it } from 'vitest';
import { crewRaidKept, CREW_STEP_BACK_AT, minWalkMs, empSpots, hunterBounty, shardSpots, signalRating, straySpots, ZAP_SIGNAL_POINTS, HUNTERS_PER_ZONE, SHARDS_PER_DAY, ZONE_COUNT, goldShardIndex, hunterPenalty, hunterRoutes, isGoldShard, patrolAt, walkable, buildWorld, zoneOf } from '../../src/game';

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

  it('one EMP spike per zone, on open ground, never on a shard or stray', () => {
    const w = buildWorld();
    for (let d = 20000; d < 20030; d++) {
      const spots = empSpots(d);
      expect(spots).toHaveLength(ZONE_COUNT);
      const taken = new Set([...shardSpots(d), ...straySpots(d)].map((p) => `${p.x},${p.y}`));
      spots.forEach((p, z) => {
        expect(zoneOf(p.y)).toBe(z);
        expect(walkable(w, p.x, p.y, ZONE_COUNT)).toBe(true);
        expect(taken.has(`${p.x},${p.y}`)).toBe(false);
      });
    }
  });

  it('bounties grow by zone and Node Core, and zaps add to the weekly rating', () => {
    expect(hunterBounty(0, 1)).toBe(40);
    expect(hunterBounty(3, 5)).toBe(800);
    expect(signalRating([], 'me', 2)).toBe(2 * ZAP_SIGNAL_POINTS);
  });

  it('pickups need walking time, with slack', () => {
    expect(minWalkMs({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(0);
    expect(minWalkMs({ x: 0, y: 0 }, { x: 20, y: 20 })).toBe(2000);
  });

  it('rival crews step back as real players move in', () => {
    const kept = (real: number) => Array.from({ length: 100 }, (_, s) => s).filter((s) => crewRaidKept(s, real)).length;
    expect(kept(0)).toBe(100);
    expect(kept(5)).toBe(50);
    expect(kept(CREW_STEP_BACK_AT)).toBe(0);
  });
});
