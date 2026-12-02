import { describe, expect, it } from 'vitest';
import { STRAYS_PER_DAY, UNIT_KINDS, buildWorld, combinePower, findPath, shardSpots, strayKind, straySpots, unitLevelCost, zoneOf } from '../../src/game';

const none = { attackPct: 0, defensePct: 0, salvagePct: 0, protectPct: 0 };

describe('units', () => {
  it('only squad units add power, by level', () => {
    const p = combinePower({ ...none, attackPct: 3 }, [
      { kind: 'dart', level: 2, copies: 0, equipped: true },
      { kind: 'relay', level: 1, copies: 0, equipped: true },
      { kind: 'bulwark', level: 3, copies: 0, equipped: true },
      { kind: 'mirror', level: 2, copies: 0, equipped: true },
      { kind: 'sentry', level: 5, copies: 0, equipped: false },
    ]);
    expect(p.attackPct).toEqual({ strike: 3 + 6 + 1, siege: 4, swarm: 4 });
    expect(p.defensePct).toBe(6 + 2);
    expect(p.protectPct).toBe(2);
  });

  it('level costs grow and stop at 5', () => {
    expect(unitLevelCost(1)).toEqual({ copies: 1, core: 150 });
    expect(unitLevelCost(4)).toEqual({ copies: 4, core: 2400 });
    expect(unitLevelCost(5)).toBeNull();
  });

  it('places one reachable stray per zone each day, never on a shard', () => {
    const w = buildWorld();
    const s = straySpots(20500);
    expect(s).toHaveLength(STRAYS_PER_DAY);
    expect(s.map((p) => zoneOf(p.y))).toEqual([0, 1, 2, 3]);
    const shards = new Set(shardSpots(20500).map((p) => `${p.x},${p.y}`));
    for (const p of s) {
      expect(shards.has(`${p.x},${p.y}`)).toBe(false);
      expect(findPath(w, w.start, p, zoneOf(p.y))).not.toBeNull();
    }
    const kinds = new Set<string>();
    for (let d = 20500; d < 20530; d++) for (let i = 0; i < 4; i++) kinds.add(strayKind(d, i));
    expect(kinds.size).toBe(UNIT_KINDS.length);
  });
});

describe('unit forms', () => {
  it('changes form at levels 3 and 5', async () => {
    const { unitForm, unitFormName, UNIT_FORMS, UNIT_KINDS } = await import('../../src/game');
    expect([1, 2, 3, 4, 5].map(unitForm)).toEqual([0, 0, 1, 1, 2]);
    expect(unitFormName('dart', 1)).toBe('Spark Dart');
    expect(unitFormName('dart', 5)).toBe('Storm Comet');
    for (const k of UNIT_KINDS) expect(new Set(UNIT_FORMS[k]).size).toBe(3);
  });
});
