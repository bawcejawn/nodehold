import { describe, expect, it } from 'vitest';
import { DAY_MS, type RaidRecord, signalPoints, signalRating, weekStartMs, weekTitle } from '../../src/game';

const win = (a: string, d: string, revenge = false): RaidRecord => ({ attackerId: a, defenderId: d, attack: 5000, defense: 1000, winner: 'attacker', revenge });
const held = (a: string, d: string): RaidRecord => ({ attackerId: a, defenderId: d, attack: 500, defense: 1000, winner: 'defender', revenge: false });

describe('signal rating', () => {
  it('rewards wins by stars, revenge, and holding off raids', () => {
    expect(signalPoints(win('a', 'b'), 'a')).toBe(30);
    expect(signalPoints(win('a', 'b', true), 'a')).toBe(35);
    expect(signalPoints(win('a', 'b'), 'b')).toBe(-4);
    expect(signalPoints(held('a', 'b'), 'a')).toBe(-3);
    expect(signalPoints(held('a', 'b'), 'b')).toBe(8);
    expect(signalPoints(win('a', 'b'), 'c')).toBe(0);
  });

  it('never drops below zero', () => {
    expect(signalRating([held('a', 'b'), held('a', 'c')], 'a')).toBe(0);
    expect(signalRating([win('a', 'b'), held('c', 'a')], 'a')).toBe(38);
  });

  it('weeks start on Monday UTC and titles go to the top three only', () => {
    const now = Date.UTC(2026, 11, 2, 15); // Wednesday
    expect(weekStartMs(now)).toBe(Date.UTC(2026, 10, 30));
    expect(weekStartMs(Date.UTC(2026, 10, 30))).toBe(Date.UTC(2026, 10, 30));
    expect(weekStartMs(Date.UTC(2026, 10, 30) - 1)).toBe(Date.UTC(2026, 10, 30) - 7 * DAY_MS);
    expect(weekTitle(1)).toBe('Sector Prime');
    expect(weekTitle(3)).toBe('Relay Captain');
    expect(weekTitle(4)).toBeNull();
  });
});
