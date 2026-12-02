import { describe, expect, it } from 'vitest';
import { DAY_MS, WORLD_EVENTS, dayNumber, primeStray, weekStartMs, withEventBonus, worldEventFor, worldEventInfo } from '../../src/game';

describe('weekly world events', () => {
  it('one event per Monday-to-Sunday week, rotating through all of them', () => {
    const monday = dayNumber(Date.UTC(2026, 10, 30));
    const seen = new Set<string>();
    for (let w = 0; w < WORLD_EVENTS.length; w++) {
      const e = worldEventFor(monday + w * 7);
      for (let d = 1; d < 7; d++) expect(worldEventFor(monday + w * 7 + d).id).toBe(e.id);
      seen.add(e.id);
    }
    expect(seen.size).toBe(WORLD_EVENTS.length);
  });

  it('ends at the next Monday and names the next event', () => {
    const day = dayNumber(Date.UTC(2026, 11, 2));
    const info = worldEventInfo(day);
    expect(info.endsAt).toBe(weekStartMs(Date.UTC(2026, 11, 2)) + 7 * DAY_MS);
    expect(info.next.id).toBe(worldEventFor(day + 7).id);
  });

  it('Prime Week has a Prime stray every day', () => {
    let d = 20000;
    while (worldEventFor(d).id !== 'prime') d++;
    for (let i = 0; i < 7 && worldEventFor(d + i).id === 'prime'; i++) expect(primeStray(d + i)).not.toBeNull();
  });

  it('bonuses round down and zero means no change', () => {
    expect(withEventBonus(75, 0)).toBe(75);
    expect(withEventBonus(75, 100)).toBe(150);
    expect(withEventBonus(75, 50)).toBe(112);
  });
});
