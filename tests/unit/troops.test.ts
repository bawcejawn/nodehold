import { describe, expect, it } from 'vitest';
import { armyFor, battleSetup, checkDrops, countOf, mainKind, parseArmy, simulate, spaceOf, type BattleSetup, TROOP_UNLOCK } from '../../src/game';

const zero = { strike: 0, siege: 0, swarm: 0 };
const lv = (n: number) => ({ node_core: n, generator: n, vault: n, walls: n, turrets: n, raid_camp: n, pulse_beacon: n });
const layout = { walls: [{ x: 3, y: 1 }], turrets: [{ x: 3, y: 2 }] };

describe('troops that unlock with Node Core', () => {
  it('Arcers unlock at Node Core 3 and Menders at 6; a full camp only brings unlocked troops', () => {
    expect(TROOP_UNLOCK.arcer).toBe(3);
    expect(TROOP_UNLOCK.mender).toBe(6);
    expect(armyFor(5, zero, false, 2).arcer.count).toBe(0);
    expect(armyFor(5, zero, false, 3).arcer.count).toBeGreaterThan(0);
    expect(armyFor(5, zero, false, 5).mender.count).toBe(0);
    expect(armyFor(5, zero, false, 6).mender.count).toBeGreaterThan(0);
  });

  it('an old saved army and an old replay still work', () => {
    const a = parseArmy({ strike: 2, siege: 1, swarm: 3, queue: '[]' });
    expect(a.troops).toEqual({ strike: 2, siege: 1, swarm: 3, arcer: 0, mender: 0 });
    expect(spaceOf(a.troops)).toBe(2 * 2 + 6 + 3);
    const s = battleSetup({ layout, levels: lv(3), defensePct: 0, attackerCampLevel: 3, attackPct: zero });
    const old = { ...s, army: { strike: s.army.strike, siege: s.army.siege, swarm: s.army.swarm } } as BattleSetup;
    expect(countOf(old, 'arcer')).toBe(0);
    expect(checkDrops(old, [{ kind: 'arcer', x: -1, y: 3, n: 1 }])).toMatch(/only have 0/);
    expect(simulate(old, [{ kind: 'strike', x: -1, y: 3, n: 2 }]).duration).toBeGreaterThan(0);
  });

  it('Arcers hit buildings from range', () => {
    const s = battleSetup({ layout, levels: lv(1), defensePct: 0, attackerCampLevel: 4, attackPct: zero, owned: { arcer: 1 }, attackerNodeCore: 3 });
    let firstHit: { x: number; y: number } | null = null;
    simulate(s, [{ kind: 'arcer', x: 3, y: -1, n: 1 }], (t) => {
      const a = t.troops[0]!;
      if (!firstHit && a.hitting !== null && a.hitting !== undefined) {
        const tg = s.structures[a.hitting]!;
        firstHit = { x: Math.abs(tg.x - a.x), y: Math.abs(tg.y - a.y) };
      }
    });
    expect(firstHit).not.toBeNull();
    expect(Math.hypot(firstHit!.x, firstHit!.y)).toBeGreaterThan(1.5);
  });

  it('Menders heal troops near them and never attack', () => {
    const s = battleSetup({ layout, levels: lv(4), defensePct: 0, attackerCampLevel: 6, attackPct: zero, owned: { siege: 2, mender: 1 }, attackerNodeCore: 6 });
    let heals = 0;
    let menderHit = false;
    const withM = simulate(s, [{ kind: 'siege', x: 3, y: -1, n: 2 }, { kind: 'mender', x: 3, y: -1, n: 1 }], (t) => {
      heals += t.heals.length;
      if (t.troops.some((tr) => tr.kind === 'mender' && tr.hitting !== null)) menderHit = true;
    });
    expect(heals).toBeGreaterThan(0);
    expect(menderHit).toBe(false);
    const without = simulate(s, [{ kind: 'siege', x: 3, y: -1, n: 2 }]);
    expect(withM.destruction).toBeGreaterThanOrEqual(without.destruction);
  });

  it('a battle with only Menders left ends instead of running the clock out', () => {
    const s = battleSetup({ layout, levels: lv(8), defensePct: 0, attackerCampLevel: 6, attackPct: zero, owned: { mender: 1 }, attackerNodeCore: 6 });
    expect(simulate(s, [{ kind: 'mender', x: 3, y: -1, n: 1 }]).duration).toBeLessThan(5);
  });

  it('Arcers count as Sparks and Menders as Rams for the attack style', () => {
    expect(mainKind([{ kind: 'arcer', x: -1, y: 0, n: 5 }, { kind: 'swarm', x: -1, y: 0, n: 3 }])).toBe('strike');
  });
});
