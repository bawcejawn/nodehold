import { describe, expect, it } from 'vitest';
import { armyFor, battleSetup, checkDrops, crewAttack, crewTest, crewTroops, defaultLayout, scoutedSides, simulate } from '../../src/game';

function setupAt(level: number, layout = defaultLayout(level, level)) {
  const attackPct = { strike: 0, siege: 0, swarm: 0 };
  return battleSetup({
    layout,
    levels: { node_core: level, generator: level, vault: level, walls: level, turrets: level, raid_camp: level, pulse_beacon: 1 },
    defensePct: 0,
    attackerCampLevel: level,
    attackPct,
    owned: crewTroops(armyFor(level, attackPct), level),
  });
}

describe('rival crew battles', () => {
  it('scouts two different sides', () => {
    for (let pick = 0; pick < 50; pick++) {
      const [a, b] = scoutedSides(pick);
      expect(a).not.toBe(b);
    }
  });

  it('brings a legal army and is the same every time', () => {
    const setup = setupAt(3);
    const a = crewAttack(setup, 7);
    expect(checkDrops(setup, a.drops)).toBeNull();
    expect(crewAttack(setup, 7)).toEqual(a);
    expect(simulate(setup, a.drops)).toEqual(simulate(setup, a.drops));
  });

  it('the test finds the weakest side, and it is the side that does the most damage', () => {
    const setup = setupAt(4);
    const t = crewTest(setup);
    expect(t.sides).toHaveLength(4);
    const worst = t.sides.find((s) => s.side === t.worst)!;
    for (const s of t.sides) expect(s.stars * 1000 + s.destruction).toBeLessThanOrEqual(worst.stars * 1000 + worst.destruction);
  });

  it('a base with no turrets falls, a full one does better', () => {
    const level = 4;
    const empty = crewTest(setupAt(level, { walls: [], turrets: [] }));
    const full = crewTest(setupAt(level));
    const total = (x: typeof empty) => x.sides.reduce((s, y) => s + y.destruction, 0);
    expect(total(empty)).toBeGreaterThan(total(full));
  });
});

describe('next crew raid countdown', () => {
  it('is the first planned raid still to come', async () => {
    const { nextRivalRaidAt, rivalRaidPlan, rivalSlot } = await import('../../src/game');
    const now = Date.UTC(2026, 11, 3, 1, 0);
    const at = nextRivalRaidAt('player-x', now);
    expect(at).not.toBeNull();
    expect(at!).toBeGreaterThan(now);
    for (let s = rivalSlot(now); s < rivalSlot(at!); s++) {
      const p = rivalRaidPlan('player-x', s);
      if (p) expect(p.at).toBeLessThanOrEqual(now);
    }
  });
});
