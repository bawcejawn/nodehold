import { describe, expect, it } from 'vitest';
import { leagueBonus, leagueOf, nextLeague, trophyChange } from '../../src/game';

describe('leagues', () => {
  it('finds the league by trophies', () => {
    expect(leagueOf(0).id).toBe('copper');
    expect(leagueOf(300).id).toBe('silver');
    expect(leagueOf(9999).id).toBe('prime');
    expect(nextLeague(250)?.id).toBe('silver');
    expect(nextLeague(5000)).toBeNull();
  });
  it('stars win trophies, no stars lose a few, never below zero', () => {
    expect(trophyChange(3, 100, 100)).toEqual({ attacker: 24, defender: -24 });
    expect(trophyChange(0, 100, 100)).toEqual({ attacker: -6, defender: 6 });
    expect(trophyChange(0, 2, 100).attacker).toBe(-2);
    expect(trophyChange(1, 0, 500).attacker).toBe(13);
    expect(trophyChange(2, 500, 3).defender).toBe(-3);
  });
  it('league bonus grows with the league', () => {
    expect(leagueBonus(0, 1000)).toBe(0);
    expect(leagueBonus(600, 1000)).toBe(150);
  });
});
