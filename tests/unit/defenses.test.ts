import { describe, expect, it } from 'vitest';
import { battleSetup, checkLayout, crewExtraPct, defaultLayout, maxPieces, parseLayout, simulate, type Layout, type TickState } from '../../src/game';

const zero = { strike: 0, siege: 0, swarm: 0 };
const lv = (n: number, nc = n) => ({ node_core: nc, generator: n, vault: n, walls: n, turrets: n, raid_camp: n, pulse_beacon: n });

describe('defenses that unlock with Node Core', () => {
  it('crews bring more troops against towers and mines', () => {
    expect(crewExtraPct(defaultLayout(3, 3, 3))).toBe(0);
    expect(crewExtraPct(defaultLayout(8, 8, 8))).toBeGreaterThan(crewExtraPct(defaultLayout(5, 5, 5)));
  });

  it('Arc Towers unlock at Node Core 4 and 7, mines at 5 and 8', () => {
    expect(maxPieces(3, 3, 3)).toMatchObject({ towers: 0, mines: 0 });
    expect(maxPieces(4, 4, 4)).toMatchObject({ towers: 1, mines: 0 });
    expect(maxPieces(5, 5, 5)).toMatchObject({ towers: 1, mines: 2 });
    expect(maxPieces(7, 7, 7)).toMatchObject({ towers: 2, mines: 2 });
    expect(maxPieces(8, 8, 8)).toMatchObject({ towers: 2, mines: 4 });
  });

  it('the default layout places them on free tiles, and every default layout is legal', () => {
    for (let nc = 1; nc <= 8; nc++) {
      const l = defaultLayout(nc, nc, nc);
      expect(checkLayout(l, nc, nc, nc)).toBeNull();
      expect(l.towers).toHaveLength(maxPieces(nc, nc, nc).towers);
      expect(l.mines).toHaveLength(maxPieces(nc, nc, nc).mines);
    }
  });

  it('a saved layout from before the unlock gets the new pieces placed for you', () => {
    const old = JSON.stringify(defaultLayout(5, 5));
    const l = parseLayout(old, 5, 5, 5);
    expect(l.walls).toEqual(defaultLayout(5, 5).walls);
    expect(l.towers).toHaveLength(1);
    expect(l.mines).toHaveLength(2);
    expect(checkLayout(l, 5, 5, 5)).toBeNull();
    expect(checkLayout({ walls: [], turrets: [], towers: [{ x: 0, y: 0 }] }, 5, 5, 3)).toMatch(/Node Core 4/);
    expect(checkLayout({ walls: [{ x: 0, y: 0 }], turrets: [], mines: [{ x: 0, y: 0 }] }, 5, 5, 5)).toMatch(/share/);
  });

  it('an Arc Tower blast hits a whole group of troops at once', () => {
    const layout: Layout = { walls: [], turrets: [], towers: [{ x: 3, y: 0 }] };
    const setup = battleSetup({ layout, levels: lv(4), defensePct: 0, attackerCampLevel: 4, attackPct: zero, owned: { strike: 0, siege: 0, swarm: 10 } });
    expect(setup.structures.filter((s) => s.kind === 'tower')).toHaveLength(1);
    let most = 0;
    simulate(setup, [{ kind: 'swarm', x: 3, y: -1, n: 10 }], (s: TickState) => {
      for (const b of s.blasts) {
        if (b.kind !== 'tower') continue;
        const hit = s.troops.filter((t) => t.spawned && (t.x - b.x) ** 2 + (t.y - b.y) ** 2 <= b.r * b.r).length;
        most = Math.max(most, hit);
      }
    });
    expect(most).toBeGreaterThanOrEqual(3);
  });

  it('Rams go for Arc Towers and Mites stay away from them', () => {
    const layout: Layout = { walls: [], turrets: [], towers: [{ x: 3, y: 1 }] };
    const setup = battleSetup({ layout, levels: lv(4), defensePct: 0, attackerCampLevel: 4, attackPct: zero, owned: { strike: 0, siege: 1, swarm: 1 } });
    const tower = setup.structures.find((s) => s.kind === 'tower')!;
    const firstTarget: Record<string, number | null> = {};
    simulate(setup, [{ kind: 'siege', x: 3, y: -1, n: 1 }, { kind: 'swarm', x: 3, y: -1, n: 1 }], (s) => {
      for (const t of s.troops) if (t.spawned && firstTarget[t.kind] === undefined && t.target !== null) firstTarget[t.kind] = t.target;
    });
    expect(firstTarget.siege).toBe(tower.id);
    expect(firstTarget.swarm).not.toBe(tower.id);
  });

  it('a mine goes off once, under the first troops that walk over it, and is hidden from the target count', () => {
    const layout: Layout = { walls: [], turrets: [{ x: 3, y: 1 }], mines: [{ x: 3, y: 0 }] };
    const setup = battleSetup({ layout, levels: lv(5), defensePct: 0, attackerCampLevel: 1, attackPct: zero, owned: { strike: 5, siege: 0, swarm: 0 } });
    expect(setup.mines).toEqual([{ x: 3, y: 0 }]);
    expect(setup.structures.some((s) => s.x === 3 && s.y === 0)).toBe(false);
    let booms = 0;
    const r = simulate(setup, [{ kind: 'strike', x: 3, y: -1, n: 5 }], (s) => {
      booms += s.blasts.filter((b) => b.kind === 'mine').length;
    });
    expect(booms).toBe(1);
    const none = simulate({ ...setup, mines: undefined, mine: undefined }, [{ kind: 'strike', x: 3, y: -1, n: 5 }]);
    expect(r.lost.strike).toBeGreaterThanOrEqual(none.lost.strike);
  });

  it('bases with towers and mines are harder but still beatable by a stronger camp', () => {
    const plain = battleSetup({ layout: defaultLayout(5, 5), levels: lv(5), defensePct: 0, attackerCampLevel: 7, attackPct: zero });
    const armed = battleSetup({ layout: defaultLayout(5, 5, 5), levels: lv(5), defensePct: 0, attackerCampLevel: 7, attackPct: zero });
    const drops = [
      { kind: 'siege' as const, x: -1, y: 3, n: plain.army.siege.count },
      { kind: 'strike' as const, x: -1, y: 2, n: plain.army.strike.count },
      { kind: 'swarm' as const, x: 3, y: 7, n: plain.army.swarm.count },
    ];
    const a = simulate(plain, drops);
    const b = simulate(armed, drops);
    const lostA = a.lost.strike + a.lost.siege + a.lost.swarm;
    const lostB = b.lost.strike + b.lost.siege + b.lost.swarm;
    expect(lostB).toBeGreaterThanOrEqual(lostA);
    expect(b.destruction).toBeLessThan(a.destruction);
    expect(b.stars).toBeGreaterThanOrEqual(1);
  });
});

describe('Node Core ladder', () => {
  it('every level from 3 to 8 brings something new', async () => {
    const { nodeCoreBrings, nodeCoreLadder, levelUnlocks } = await import('../../src/game');
    for (let l = 3; l <= 8; l++) expect(nodeCoreBrings(l).length).toBeGreaterThan(0);
    expect(nodeCoreBrings(3)).toContain('New troop: Arcers');
    expect(nodeCoreBrings(4)).toEqual(expect.arrayContaining(['New defense: Arc Tower', '+1 builder']));
    expect(nodeCoreBrings(5)).toContain('New defense: 2 Mines');
    expect(nodeCoreBrings(6)).toContain('New troop: Menders');
    expect(nodeCoreBrings(8)).toContain('Hard Fork');
    expect(nodeCoreLadder()).toHaveLength(8);
    expect(levelUnlocks('node_core', 4)).toContain('New defense: Arc Tower');
  });
});
