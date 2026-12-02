import { describe, expect, it } from 'vitest';
import { RIVAL_CATCHUP_SLOTS, RIVAL_SLOT_MS, dueRivalRaids, rivalRaidPlan, rivalSlot } from '../../src/game';

describe('rival raid schedule', () => {
  it('is fixed per player and slot, and lands inside its slot', () => {
    for (let s = 1000; s < 1100; s++) {
      const a = rivalRaidPlan('node-a', s);
      expect(rivalRaidPlan('node-a', s)).toEqual(a);
      if (!a) continue;
      expect(a.at).toBeGreaterThanOrEqual(s * RIVAL_SLOT_MS);
      expect(a.at).toBeLessThan((s + 1) * RIVAL_SLOT_MS);
      expect(a.bonusPct).toBeGreaterThanOrEqual(-10);
      expect(a.bonusPct).toBeLessThan(40);
    }
  });

  it('raids about half the slots', () => {
    let n = 0;
    for (let s = 0; s < 1000; s++) if (rivalRaidPlan('node-b', s)) n++;
    expect(n).toBeGreaterThan(450);
    expect(n).toBeLessThan(650);
  });

  it('catches up at most a day, oldest first, and leaves a future raid pending', () => {
    const now = 5000 * RIVAL_SLOT_MS + RIVAL_SLOT_MS / 2;
    const { raids, synced } = dueRivalRaids('node-c', 0, now);
    expect(raids.every((r) => r.slot > rivalSlot(now) - RIVAL_CATCHUP_SLOTS)).toBe(true);
    expect(raids.every((r) => r.at <= now)).toBe(true);
    for (let i = 1; i < raids.length; i++) expect(raids[i]!.at).toBeGreaterThan(raids[i - 1]!.at);
    const cur = rivalRaidPlan('node-c', rivalSlot(now));
    expect(synced).toBe(cur && cur.at > now ? rivalSlot(now) - 1 : rivalSlot(now));
    expect(dueRivalRaids('node-c', synced, now).raids).toEqual([]);
  });
});
