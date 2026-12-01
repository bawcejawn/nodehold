import { describe, expect, it } from 'vitest';
import {
  advanceStreak,
  coreBand,
  isBullying,
  isShielded,
  manhattan,
  nextResetAt,
  periodId,
  producerBoostBp,
  shieldAfterAttacking,
  step,
  type StreakState,
} from '../../src/game';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-02T15:00:00Z');

describe('shields', () => {
  it('newbie and raid shields block raids', () => {
    expect(isShielded({ newbieShieldEndsAt: T0 + 1, shieldEndsAt: 0 }, T0)).toBe(true);
    expect(isShielded({ newbieShieldEndsAt: 0, shieldEndsAt: T0 + 1 }, T0)).toBe(true);
    expect(isShielded({ newbieShieldEndsAt: T0, shieldEndsAt: T0 - 1 }, T0)).toBe(false);
  });

  it('attacking ends a normal shield but not an expired one', () => {
    expect(shieldAfterAttacking(T0 + 1000, T0)).toBe(T0);
    expect(shieldAfterAttacking(T0 - 1000, T0)).toBe(T0 - 1000);
  });
});

describe('anti-bullying', () => {
  it('blocks targets more than 3 Node Core levels below', () => {
    expect(isBullying(5, 1)).toBe(true);
    expect(isBullying(5, 2)).toBe(false);
    expect(isBullying(1, 8)).toBe(false);
  });
});

describe('periods', () => {
  it('uses the UTC date and resets at midnight UTC', () => {
    expect(periodId(T0)).toBe('2026-12-02');
    expect(periodId(Date.parse('2026-12-02T23:59:59Z'))).toBe('2026-12-02');
    expect(periodId(Date.parse('2026-12-03T00:00:00Z'))).toBe('2026-12-03');
    expect(nextResetAt(T0)).toBe(Date.parse('2026-12-03T00:00:00Z'));
  });
});

describe('streak', () => {
  const fresh: StreakState = { streak: 0, lastSeenPeriodId: null, skipsUsedWeek: 0, weekId: 0, shieldTokens: 0 };

  it('starts at 1 and grows by one a day', () => {
    let s = advanceStreak(fresh, T0).state;
    expect(s.streak).toBe(1);
    expect(advanceStreak(s, T0 + 1000).counted).toBe(false);
    s = advanceStreak(s, T0 + DAY).state;
    expect(s.streak).toBe(2);
  });

  it('forgives one missed day per week, not two', () => {
    // Monday 2026-11-30
    const mon = Date.parse('2026-11-30T12:00:00Z');
    let s = advanceStreak(fresh, mon).state;
    s = advanceStreak(s, mon + 2 * DAY).state; // skipped Tuesday
    expect(s.streak).toBe(2);
    expect(s.skipsUsedWeek).toBe(1);
    s = advanceStreak(s, mon + 4 * DAY).state; // skipped Thursday too
    expect(s.streak).toBe(1);
  });

  it('a 7-day streak grants one shield token, max 1', () => {
    let s = fresh;
    for (let i = 0; i < 7; i++) s = advanceStreak(s, T0 + i * DAY).state;
    expect(s.streak).toBe(7);
    expect(s.shieldTokens).toBe(1);
    for (let i = 7; i < 14; i++) s = advanceStreak(s, T0 + i * DAY).state;
    expect(s.streak).toBe(14);
    expect(s.shieldTokens).toBe(1);
  });
});

describe('map helpers', () => {
  it('uses Manhattan distance', () => {
    expect(manhattan(0, 0, 2, 1)).toBe(3);
  });

  it('moves four ways and stays inside the 32x32 sector', () => {
    expect(step(5, 5, 'n')).toEqual({ x: 5, y: 4 });
    expect(step(5, 5, 'e')).toEqual({ x: 6, y: 5 });
    expect(step(0, 0, 'w')).toBeNull();
    expect(step(31, 31, 's')).toBeNull();
  });

  it('reports a stockpile band, not exact Core', () => {
    expect(coreBand(100, 2000)).toBe('light');
    expect(coreBand(1000, 2000)).toBe('fair');
    expect(coreBand(1900, 2000)).toBe('heavy');
  });
});

describe('producer boost', () => {
  it('is 0 with no producer, 1% for small, 5% for the top', () => {
    expect(producerBoostBp(null, 1000)).toBe(0);
    expect(producerBoostBp(0, 1000)).toBe(100);
    expect(producerBoostBp(1000, 1000)).toBe(500);
    expect(producerBoostBp(500, 1000)).toBe(300);
    expect(producerBoostBp(5, 0)).toBe(500);
  });
});
