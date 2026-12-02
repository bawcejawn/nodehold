import { describe, expect, it } from 'vitest';
import { seasonEndMs, seasonIndex, seasonNumber, seasonSkins, seasonStartMs, seasonTitle } from '../../src/game';

describe('seasons', () => {
  it('Season 1 holds 2 Dec 2026 and seasons are 4 Monday-start weeks back to back', () => {
    const now = Date.UTC(2026, 11, 2, 12);
    const s = seasonIndex(now);
    expect(seasonNumber(s)).toBe(1);
    expect(seasonStartMs(s)).toBeLessThanOrEqual(now);
    expect(seasonEndMs(s)).toBeGreaterThan(now);
    expect(seasonEndMs(s) - seasonStartMs(s)).toBe(28 * 86_400_000);
    expect(new Date(seasonStartMs(s)).getUTCDay()).toBe(1);
    expect(seasonIndex(seasonEndMs(s))).toBe(s + 1);
    expect(seasonIndex(seasonEndMs(s) - 1)).toBe(s);
  });

  it('titles and base looks for the top 3 only', () => {
    expect(seasonTitle(1)).toBe('Season Prime');
    expect(seasonTitle(4)).toBeNull();
    expect(seasonSkins(1)).toEqual(['season_crown', 'season_halo']);
    expect(seasonSkins(3)).toEqual(['season_halo']);
    expect(seasonSkins(0)).toEqual([]);
  });
});
