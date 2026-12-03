import { describe, expect, it } from 'vitest';
import { LAYOUT_MAX_PCT, checkLayout, defaultLayout, layoutBonus, maxPieces, parseLayout } from '../../src/game';

describe('base layout', () => {
  it('piece limits grow with Walls and Turrets', () => {
    expect(maxPieces(1, 1)).toEqual({ walls: 2, turrets: 1, towers: 0, mines: 0 });
    expect(maxPieces(4, 3)).toEqual({ walls: 8, turrets: 3, towers: 0, mines: 0 });
  });

  it('the default layout is balanced and stays inside the limits', () => {
    expect(layoutBonus(defaultLayout(1, 1))).toEqual({ strike: 4, siege: 2, swarm: 2 });
    expect(layoutBonus(defaultLayout(2, 2))).toEqual({ strike: 4, siege: 4, swarm: 4 });
    expect(layoutBonus(defaultLayout(8, 8))).toEqual({ strike: 15, siege: 15, swarm: 15 });
    for (let w = 1; w <= 8; w++) for (let t = 1; t <= 8; t++) expect(checkLayout(defaultLayout(w, t), w, t)).toBeNull();
  });

  it('stacking one side beats that stance and leaves the rest open', () => {
    const west = {
      walls: [
        { x: 0, y: 2 },
        { x: 1, y: 2 },
        { x: 2, y: 2 },
        { x: 0, y: 3 },
      ],
      turrets: [{ x: 1, y: 1 }],
    };
    const b = layoutBonus(west);
    expect(b.strike).toBe(10);
    expect(b.siege).toBe(0);
    expect(b.swarm).toBeLessThan(b.strike);
  });

  it('a side never adds more than the cap', () => {
    const walls = [];
    for (let y = 2; y <= 4; y++) for (let x = 0; x <= 2; x++) walls.push({ x, y });
    expect(layoutBonus({ walls, turrets: [] }).strike).toBe(LAYOUT_MAX_PCT);
  });

  it('refuses too many pieces, the core tile, off-grid tiles and shared tiles', () => {
    expect(checkLayout({ walls: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], turrets: [] }, 1, 1)).toMatch(/up to 2 wall/);
    expect(checkLayout({ walls: [], turrets: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }, 1, 1)).toMatch(/up to 1 turret/);
    expect(checkLayout({ walls: [{ x: 3, y: 3 }], turrets: [] }, 1, 1)).toMatch(/core/);
    expect(checkLayout({ walls: [{ x: 7, y: 0 }], turrets: [] }, 1, 1)).toMatch(/off the grid/);
    expect(checkLayout({ walls: [{ x: 1.5, y: 0 }], turrets: [] }, 1, 1)).toMatch(/off the grid/);
    expect(checkLayout({ walls: [{ x: 1, y: 1 }], turrets: [{ x: 1, y: 1 }] }, 1, 1)).toMatch(/share/);
  });

  it('a broken or oversized saved layout falls back to the default', () => {
    expect(parseLayout('not json', 2, 2)).toEqual(defaultLayout(2, 2));
    expect(parseLayout(null, 2, 2)).toEqual(defaultLayout(2, 2));
    const big = JSON.stringify(defaultLayout(4, 4));
    expect(parseLayout(big, 1, 1)).toEqual(defaultLayout(1, 1));
    expect(parseLayout(big, 4, 4)).toEqual(defaultLayout(4, 4));
  });
});
