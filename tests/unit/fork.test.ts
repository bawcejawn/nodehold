import { describe, expect, it } from 'vitest';
import { FORK_UNLOCK_NODE_CORE, MAX_FORKS, canFork, forkAttackPct, forkBadge, forkCoreBp } from '../../src/game';

describe('Hard Fork', () => {
  it('unlocks at Node Core 8 and stops at the cap', () => {
    expect(canFork(FORK_UNLOCK_NODE_CORE - 1, 0)).toBe(false);
    expect(canFork(FORK_UNLOCK_NODE_CORE, 0)).toBe(true);
    expect(canFork(FORK_UNLOCK_NODE_CORE, MAX_FORKS)).toBe(false);
  });
  it('gives +5% Core and +2% attack per fork, capped', () => {
    expect(forkCoreBp(0)).toBe(0);
    expect(forkCoreBp(2)).toBe(1000);
    expect(forkAttackPct(3)).toBe(6);
    expect(forkCoreBp(99)).toBe(forkCoreBp(MAX_FORKS));
    expect(forkAttackPct(99)).toBe(forkAttackPct(MAX_FORKS));
  });
  it('names the badge in Roman numerals', () => {
    expect(forkBadge(0)).toBeNull();
    expect(forkBadge(1)).toBe('Fork I');
    expect(forkBadge(5)).toBe('Fork V');
  });
});

describe('Hard Fork income is not cut by the 8% boost cap', () => {
  it('two forks on top of a full 8% boost earn +18%', async () => {
    const { coreEarned, combinedBoostBp, forkCoreBp } = await import('../../src/game');
    const bp = combinedBoostBp(800, 800) + forkCoreBp(2);
    expect(coreEarned(1000, 3_600_000, bp)).toBe(1180);
  });
});
