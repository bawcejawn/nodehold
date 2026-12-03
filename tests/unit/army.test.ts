import { describe, expect, it } from 'vitest';
import { STARTER_TROOPS, campCapacity, enqueue, parseArmy, settleArmy, spaceUsed, spendTroops, trainCost } from '../../src/game';

describe('army', () => {
  it('starts with the starter army and fits a level 1 camp', () => {
    const a = parseArmy(null);
    expect(a.troops).toEqual(STARTER_TROOPS);
    expect(spaceUsed(a)).toBeLessThanOrEqual(campCapacity(1));
  });
  it('trains one after another and settles finished troops', () => {
    const a = enqueue(parseArmy(null), 'siege', 2, 1000);
    expect(a.queue.map((q) => q.at)).toEqual([46000, 91000]);
    const later = settleArmy(a, 50000);
    expect(later.troops.siege).toBe(2);
    expect(later.queue).toHaveLength(1);
  });
  it('spends troops and costs a little more at higher camps', () => {
    const a = spendTroops(parseArmy(null), { strike: 2, siege: 1, swarm: 0 });
    expect(a.troops).toEqual({ strike: 3, siege: 0, swarm: 8, arcer: 0, mender: 0 });
    expect(trainCost('strike', 5)).toBeGreaterThan(trainCost('strike', 1));
  });
});
