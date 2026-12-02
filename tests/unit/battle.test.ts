import { describe, expect, it } from 'vitest';
import { autoDrops, battleSetup, checkDrops, defaultLayout, isRingCell, simulate, starsFor } from '../../src/game';

const zero = { strike: 0, siege: 0, swarm: 0 };
function setupAt(def: number, att: number) {
  const levels = { node_core: def, generator: def, vault: def, walls: def, turrets: def, raid_camp: def, pulse_beacon: def };
  return battleSetup({ layout: defaultLayout(def, def), levels, defensePct: 0, attackerCampLevel: att, attackPct: zero });
}

describe('battle', () => {
  it('stars: half destroyed, core down, everything down', () => {
    expect(starsFor(49, false)).toBe(0);
    expect(starsFor(50, false)).toBe(1);
    expect(starsFor(30, true)).toBe(1);
    expect(starsFor(80, true)).toBe(2);
    expect(starsFor(100, true)).toBe(3);
  });
  it('troops land only on the ring around the base', () => {
    expect(isRingCell(-1, 3)).toBe(true);
    expect(isRingCell(7, 7)).toBe(true);
    expect(isRingCell(0, 0)).toBe(false);
    expect(isRingCell(-2, 3)).toBe(false);
  });
  it('places every building once and never on the core', () => {
    const s = setupAt(5, 5);
    const cells = s.structures.map((x) => `${x.x},${x.y}`);
    expect(new Set(cells).size).toBe(cells.length);
    expect(s.structures.filter((x) => x.kind === 'core')).toHaveLength(1);
    expect(s.structures.filter((x) => x.kind === 'turret')).toHaveLength(5);
  });
  it('is deterministic', () => {
    const s = setupAt(4, 4);
    const d = autoDrops(s, 'siege');
    expect(simulate(s, d)).toEqual(simulate(s, d));
  });
  it('a much stronger attacker takes 3 stars; a much weaker one takes none', () => {
    const strong = setupAt(2, 6);
    expect(simulate(strong, autoDrops(strong, 'strike')).stars).toBe(3);
    const weak = setupAt(7, 2);
    expect(simulate(weak, autoDrops(weak, 'strike')).stars).toBe(0);
  });
  it('checks squad sizes', () => {
    const s = setupAt(1, 1);
    expect(checkDrops(s, [])).not.toBeNull();
    expect(checkDrops(s, [{ kind: 'siege', x: -1, y: 0, n: s.army.siege.count + 1 }])).not.toBeNull();
    expect(checkDrops(s, autoDrops(s, 'strike'))).toBeNull();
  });
});
