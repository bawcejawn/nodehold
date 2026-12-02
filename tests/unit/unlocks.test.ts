import { describe, expect, it } from 'vitest';
import { BUILDING_TYPES, type BuildingType, levelUnlocks, milestoneAt, unlockTrack } from '../../src/game';

const lv = (o: Partial<Record<BuildingType, number>> = {}) =>
  Object.fromEntries(BUILDING_TYPES.map((t) => [t, o[t] ?? 1])) as Record<BuildingType, number>;

describe('unlocks', () => {
  it('milestones sit at levels 4 and 8 only', () => {
    expect(milestoneAt(3)).toBeNull();
    expect(milestoneAt(4)).toEqual({ core: 400, pulse: 3 });
    expect(milestoneAt(8)?.core).toBe(5000);
  });

  it('describes what a level opens', () => {
    expect(levelUnlocks('walls', 2)).toEqual(['Pick a new mod', '+2 wall pieces for your layout']);
    expect(levelUnlocks('generator', 4)[0]).toMatch(/^Milestone/);
    expect(levelUnlocks('generator', 3)).toEqual(['A new look on your base']);
    expect(levelUnlocks('generator', 2)).toEqual([]);
  });

  it('the track skips gated and empty steps and lists the cheapest first', () => {
    const start = unlockTrack(lv());
    expect(start.map((s) => s.type)).toEqual(['node_core']);
    const mid = unlockTrack(lv({ node_core: 4, generator: 3 }));
    expect(mid).toHaveLength(3);
    expect(mid[0]!.cost).toBeLessThanOrEqual(mid[1]!.cost);
    expect(mid.some((s) => s.type === 'generator' && s.milestone)).toBe(true);
    expect(unlockTrack(lv(Object.fromEntries(BUILDING_TYPES.map((t) => [t, 8]))))).toEqual([]);
  });
});
