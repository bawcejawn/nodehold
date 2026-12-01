import { describe, expect, it } from 'vitest';
import { boosted, modBonuses, pendingMods, protectWithMods, resolveRaid } from '../../src/game';

const levels = { node_core: 3, generator: 1, vault: 1, walls: 3, turrets: 1, raid_camp: 2, pulse_beacon: 1 };

describe('node mods', () => {
  it('lists every reached level from 2 up that has no pick yet', () => {
    expect(pendingMods(levels, [])).toEqual([
      { building: 'raid_camp', level: 2 },
      { building: 'walls', level: 2 },
      { building: 'walls', level: 3 },
    ]);
    expect(pendingMods(levels, [{ building: 'walls', level: 2, choice: 1 }])).toHaveLength(2);
  });

  it('adds up picks', () => {
    const b = modBonuses([
      { building: 'raid_camp', level: 2, choice: 0 },
      { building: 'raid_camp', level: 3, choice: 1 },
      { building: 'walls', level: 2, choice: 0 },
      { building: 'walls', level: 3, choice: 1 },
      { building: 'turrets', level: 2, choice: 1 },
    ]);
    expect(b).toEqual({ attackPct: 5, defensePct: 3, salvagePct: 15, protectPct: 2 });
    expect(boosted(1000, 15)).toBe(1150);
    expect(protectWithMods(55, 30)).toBe(75);
  });

  it('changes raid attack and defense', () => {
    const base = { attackerRaidCampLevel: 4, stance: 'strike' as const, revenge: false, defenderWallsLevel: 4, defenderTurretsLevel: 2, defenderCore: 1000, defenderPulse: 0, defenderProtectPct: 30 };
    const plain = resolveRaid(base);
    const modded = resolveRaid({ ...base, attackBonusPct: 6, defenseBonusPct: 9 });
    expect(modded.attack).toBe(Math.floor((plain.attack * 106) / 100));
    expect(modded.defense).toBe(Math.floor((plain.defense * 109) / 100));
  });
});
