import { describe, expect, it } from 'vitest';
import {
  checkClaim,
  emptyCounters,
  isCounterStance,
  missionsForDay,
  resolveDrill,
  suggestUpgrade,
} from '../../src/game';

describe('missionsForDay', () => {
  it('always gives one upgrade, one scout, one raid and one win mission', () => {
    for (let day = 20000; day < 20020; day++) {
      const list = missionsForDay(day);
      expect(list.map((m) => m.counter)).toEqual([
        'upgrades',
        expect.stringMatching(/moves|scouted/),
        'raids',
        expect.stringMatching(/wins|counter_wins/),
      ]);
    }
  });

  it('is the same for everyone on the same day, and rotates over days', () => {
    expect(missionsForDay(20500)).toEqual(missionsForDay(20500));
    const ids = new Set<string>();
    for (let d = 0; d < 8; d++) for (const m of missionsForDay(20500 + d)) ids.add(m.id);
    expect(ids.size).toBe(8);
  });
});

describe('checkClaim', () => {
  const c = { ...emptyCounters(), upgrades: 5, moves: 9, scouted: 9, raids: 9, wins: 9, counter_wins: 9 };
  it('pays 100 Core per Node Core level and 2 Pulse', () => {
    expect(checkClaim(20000, c, 0, 0, 3)).toEqual({ ok: true, bit: 1, core: 300, pulse: 2 });
  });
  it('refuses a claimed mission, an unfinished one and the early bonus', () => {
    expect(checkClaim(20000, c, 1, 0, 1)).toEqual({ ok: false, reason: 'claimed' });
    expect(checkClaim(20000, emptyCounters(), 0, 0, 1)).toEqual({ ok: false, reason: 'not_done' });
    expect(checkClaim(20000, c, 0b0111, 4, 1)).toEqual({ ok: false, reason: 'not_done' });
    expect(checkClaim(20000, c, 0b1111, 4, 2)).toEqual({ ok: true, bit: 16, core: 500, pulse: 5 });
    expect(checkClaim(20000, c, 0, 5, 1)).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('training drill', () => {
  it('only Strike beats the walls-heavy target, at every Raid Camp level', () => {
    for (let camp = 1; camp <= 8; camp++) {
      expect(resolveDrill(camp, 'strike').winner).toBe('attacker');
      expect(resolveDrill(camp, 'swarm').winner).toBe('defender');
      expect(resolveDrill(camp, 'siege').winner).toBe('defender');
    }
  });
});

describe('isCounterStance', () => {
  it('is true for 125 and for Swarm on balanced, with or without Revenge', () => {
    expect(isCounterStance({ stancePct: 125 }, false)).toBe(true);
    expect(isCounterStance({ stancePct: 115 }, false)).toBe(true);
    expect(isCounterStance({ stancePct: 110 }, true)).toBe(false);
    expect(isCounterStance({ stancePct: 135 }, true)).toBe(true);
    expect(isCounterStance({ stancePct: 100 }, false)).toBe(false);
  });
});

describe('suggestUpgrade', () => {
  const lv = (o: Partial<Record<string, number>> = {}) => ({
    node_core: 1, generator: 1, vault: 1, walls: 1, turrets: 1, raid_camp: 1, pulse_beacon: 1, ...o,
  });
  it('suggests Node Core when everything is at the cap', () => {
    expect(suggestUpgrade({ levels: lv(), corePerHour: 60, core: 200, vaultCapacity: 2000 })?.type).toBe('node_core');
  });
  it('suggests the Generator first once Node Core is ahead', () => {
    expect(suggestUpgrade({ levels: lv({ node_core: 2 }), corePerHour: 60, core: 200, vaultCapacity: 2000 })?.type).toBe('generator');
  });
  it('suggests the Vault when it will fill soon', () => {
    expect(suggestUpgrade({ levels: lv({ node_core: 2 }), corePerHour: 600, core: 1900, vaultCapacity: 2000 })?.type).toBe('vault');
  });
});
