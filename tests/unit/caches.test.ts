import { describe, expect, it } from 'vitest';
import { CACHES_PER_DAY, cacheRewardCore, cacheTiles } from '../../src/game';

describe('signal caches', () => {
  const home = { x: 16, y: 16 };
  it('places 3 caches 2 to 5 steps from home, never on home', () => {
    const tiles = cacheTiles('player-a', 20500, home);
    expect(tiles).toHaveLength(CACHES_PER_DAY);
    for (const t of tiles) {
      const d = Math.abs(t.x - home.x) + Math.abs(t.y - home.y);
      expect(d).toBeGreaterThanOrEqual(2);
      expect(d).toBeLessThanOrEqual(5);
    }
    expect(new Set(tiles.map((t) => `${t.x},${t.y}`)).size).toBe(CACHES_PER_DAY);
  });
  it('is fixed for a player and day, and changes the next day', () => {
    expect(cacheTiles('player-a', 20500, home)).toEqual(cacheTiles('player-a', 20500, home));
    expect(cacheTiles('player-a', 20501, home)).not.toEqual(cacheTiles('player-a', 20500, home));
  });
  it('stays inside the sector at a corner and skips blocked tiles', () => {
    const corner = cacheTiles('p', 1, { x: 0, y: 0 }, new Set(['1,1', '2,0']));
    for (const t of corner) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(['1,1', '2,0']).not.toContain(`${t.x},${t.y}`);
    }
  });
  it('pays 30 Core per Node Core level', () => {
    expect(cacheRewardCore(4)).toBe(120);
  });
});
