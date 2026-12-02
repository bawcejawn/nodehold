import { describe, expect, it } from 'vitest';
import { PLOTS_PER_ZONE, ZONE_COUNT, buildWorld, findPath, placeBases, plotZone, tileAt, zoneOf } from '../../src/game';

describe('base plots in the Wastes', () => {
  const w = buildWorld();

  it('has plots in every zone, each reachable from the start', () => {
    expect(w.plots).toHaveLength(PLOTS_PER_ZONE * ZONE_COUNT);
    for (let z = 0; z < ZONE_COUNT; z++) expect(w.plots.filter((p) => zoneOf(p.y) === z)).toHaveLength(PLOTS_PER_ZONE);
    for (const p of w.plots) {
      expect(tileAt(w, p.x, p.y)).toBe('plot');
      expect(findPath(w, w.start, p, ZONE_COUNT, 2000)).not.toBeNull();
    }
  });

  it('every gym is still reachable', () => {
    for (const g of w.gyms) expect(findPath(w, w.start, g, ZONE_COUNT, 2000)).not.toBeNull();
  });

  it('closest nodes go to the first plots, and the order is stable', () => {
    const me = { x: 10, y: 10 };
    const others = [
      { id: 'far', x: 20, y: 20 },
      { id: 'b', x: 11, y: 10 },
      { id: 'a', x: 10, y: 11 },
      { id: 'mid', x: 13, y: 10 },
    ];
    expect(placeBases(me, others).map((p) => [p.base.id, p.plot])).toEqual([
      ['a', 0],
      ['b', 1],
      ['mid', 2],
      ['far', 3],
    ]);
    expect(plotZone(0)).toBe(0);
    expect(plotZone(PLOTS_PER_ZONE)).toBe(1);
  });

  it('shows at most one node per plot', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, x: i % 32, y: Math.floor(i / 32) }));
    expect(placeBases({ x: 0, y: 0 }, many)).toHaveLength(w.plots.length);
  });
});
