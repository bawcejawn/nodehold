import { describe, expect, it } from 'vitest';
import {
  BUILDING_TYPES,
  beaconBoostBp,
  beaconPulsePerHour,
  checkUpgrade,
  generatorCorePerHour,
  raidCampAttack,
  scoutRange,
  totalCostToReach,
  turretsDefense,
  upgradeCost,
  vaultCapacity,
  vaultProtectPct,
  wallsDefense,
} from '../../src/game';

// Section 2.2 table, one row per level.
const TABLE = [
  { lvl: 1, cost: null, gen: 60, cap: 3000, prot: 30, walls: 6, tur: 8, camp: 10, range: 1, beacon: 2 },
  { lvl: 2, cost: 150, gen: 120, cap: 4500, prot: 32, walls: 12, tur: 16, camp: 20, range: 1, beacon: 4 },
  { lvl: 3, cost: 330, gen: 180, cap: 6500, prot: 34, walls: 18, tur: 24, camp: 30, range: 1, beacon: 6 },
  { lvl: 4, cost: 726, gen: 240, cap: 9500, prot: 36, walls: 24, tur: 32, camp: 40, range: 2, beacon: 8 },
  { lvl: 5, cost: 1597, gen: 300, cap: 14000, prot: 40, walls: 30, tur: 40, camp: 50, range: 2, beacon: 10 },
  { lvl: 6, cost: 3514, gen: 360, cap: 21000, prot: 44, walls: 36, tur: 48, camp: 60, range: 2, beacon: 12 },
  { lvl: 7, cost: 7730, gen: 420, cap: 33000, prot: 50, walls: 42, tur: 56, camp: 70, range: 3, beacon: 14 },
  { lvl: 8, cost: 17007, gen: 480, cap: 50000, prot: 55, walls: 48, tur: 64, camp: 80, range: 3, beacon: 16 },
];

describe('cost table 2.2', () => {
  it.each(TABLE)('level $lvl matches the outline', (row) => {
    if (row.cost !== null) expect(upgradeCost(row.lvl)).toBe(row.cost);
    expect(generatorCorePerHour(row.lvl)).toBe(row.gen);
    expect(vaultCapacity(row.lvl)).toBe(row.cap);
    expect(vaultProtectPct(row.lvl)).toBe(row.prot);
    expect(wallsDefense(row.lvl)).toBe(row.walls);
    expect(turretsDefense(row.lvl)).toBe(row.tur);
    expect(raidCampAttack(row.lvl)).toBe(row.camp);
    expect(scoutRange(row.lvl)).toBe(row.range);
    expect(beaconPulsePerHour(row.lvl)).toBe(row.beacon);
  });

  it('costs follow round(150 * 2.2^(n-2))', () => {
    for (let n = 2; n <= 8; n++) expect(upgradeCost(n)).toBe(Math.round(150 * 2.2 ** (n - 2)));
  });

  it('costs to reach levels 2 through 8 add up', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map(totalCostToReach)).toEqual([150, 480, 1206, 2803, 6317, 14047, 31054]);
    expect(totalCostToReach(8) * BUILDING_TYPES.length).toBe(217378);
  });

  it('protected share never exceeds 55%', () => {
    for (let l = 1; l <= 8; l++) expect(vaultProtectPct(l)).toBeLessThanOrEqual(55);
  });

  it('beacon boost is 0% at level 1 and 3.5% at level 8', () => {
    expect(beaconBoostBp(1)).toBe(0);
    expect(beaconBoostBp(8)).toBe(350);
  });

  it('rejects levels outside 1..8', () => {
    expect(() => upgradeCost(1)).toThrow();
    expect(() => upgradeCost(9)).toThrow();
    expect(() => vaultCapacity(0)).toThrow();
  });
});

describe('upgrade checks', () => {
  it('Generator 1 -> 2 costs 150 Core', () => {
    expect(checkUpgrade('generator', 1, 2, 200)).toEqual({ ok: true, cost: 150, nextLevel: 2 });
  });

  it('blocks going above the Node Core level', () => {
    expect(checkUpgrade('generator', 1, 1, 10_000)).toMatchObject({ ok: false, reason: 'node_core_gate' });
    expect(checkUpgrade('walls', 3, 3, 10_000)).toMatchObject({ ok: false, reason: 'node_core_gate' });
  });

  it('Node Core itself is not gated', () => {
    expect(checkUpgrade('node_core', 1, 1, 150)).toEqual({ ok: true, cost: 150, nextLevel: 2 });
  });

  it('rejects when Core is short', () => {
    expect(checkUpgrade('node_core', 1, 1, 149)).toMatchObject({ ok: false, reason: 'not_enough_core', cost: 150 });
  });

  it('rejects past max level', () => {
    expect(checkUpgrade('node_core', 8, 8, 1_000_000)).toEqual({ ok: false, reason: 'max_level' });
  });
});
